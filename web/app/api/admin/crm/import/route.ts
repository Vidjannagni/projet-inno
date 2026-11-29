import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { fr } from "@/lib/i18n";

type ImportResultRow = {
  line: number;
  status: "created" | "updated" | "rejected";
  reason?: string;
};

const MAX_CSV_LENGTH = 1_000_000;
const MAX_ROWS = 2_000;
const sectorAliases: Record<string, "public" | "private" | "mixed"> = {
  public: "public",
  private: "private",
  privé: "private",
  mixed: "mixed",
  mixte: "mixed",
};

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    return NextResponse.json({ error: fr.errors.login }, { status: 401 });
  }
  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .single();
  if (profileError || !profile) {
    console.error("Profil utilisateur introuvable.", profileError);
    return NextResponse.json({ error: fr.errors.admin }, { status: 500 });
  }
  if (profile.role !== "admin") {
    return NextResponse.json({ error: fr.errors.notAllowed }, { status: 403 });
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: fr.errors.adminInput }, { status: 400 });
  }
  if (
    !payload ||
    typeof payload !== "object" ||
    !("kind" in payload) ||
    !("csv" in payload) ||
    (payload.kind !== "doctors" && payload.kind !== "portfolios") ||
    typeof payload.csv !== "string" ||
    payload.csv.length > MAX_CSV_LENGTH
  ) {
    return NextResponse.json({ error: fr.errors.adminInput }, { status: 400 });
  }

  let records: string[][];
  try {
    records = parseCsv(payload.csv);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : fr.app.csvMalformed },
      { status: 400 },
    );
  }
  const [header, ...rows] = records;
  const expectedHeader = payload.kind === "doctors"
    ? ["external_ref", "full_name", "specialty", "city", "territory", "sector", "priority"]
    : ["msr_email", "doctor_external_ref", "visit_frequency_days"];
  if (!header || !sameColumns(header, expectedHeader)) {
    return NextResponse.json(
      { error: fr.app.csvHeaderError.replace("{columns}", expectedHeader.join(", ")) },
      { status: 400 },
    );
  }
  if (rows.length > MAX_ROWS) {
    return NextResponse.json({ error: fr.app.csvTooManyRows }, { status: 413 });
  }

  let resultRows: ImportResultRow[];
  try {
    resultRows = payload.kind === "doctors"
      ? await importDoctors(supabase, rows)
      : await importPortfolios(supabase, rows);
  } catch (error) {
    console.error("Import CRM impossible.", error);
    return NextResponse.json({ error: fr.errors.admin }, { status: 500 });
  }
  const counts = {
    created: resultRows.filter((row) => row.status === "created").length,
    updated: resultRows.filter((row) => row.status === "updated").length,
    rejected: resultRows.filter((row) => row.status === "rejected").length,
  };
  return NextResponse.json({ ...counts, rows: resultRows });
}

async function importDoctors(
  supabase: Awaited<ReturnType<typeof createClient>>,
  rows: string[][],
): Promise<ImportResultRow[]> {
  const territoriesQuery = await supabase.from("territories").select("id, name");
  if (territoriesQuery.error) {
    console.error("Chargement des territoires pour l’import impossible.", territoriesQuery.error);
    throw new Error(fr.errors.admin);
  }
  const territoryIdByName = new Map(
    (territoriesQuery.data ?? []).map((territory) => [normalize(territory.name), territory.id]),
  );
  const seen = new Set<string>();
  const accepted: {
    line: number;
    external_ref: string;
    full_name: string;
    specialty: string;
    city: string | null;
    territory_id: string | null;
    sector: "public" | "private" | "mixed" | null;
    priority: "A" | "B" | "C";
  }[] = [];
  const rejected = new Map<number, string>();

  rows.forEach((columns, index) => {
    const line = index + 2;
    if (columns.every((value) => !value.trim())) return;
    if (columns.length !== 7) {
      rejected.set(line, fr.app.csvColumnCount);
      return;
    }
    const [externalRef, fullName, specialty, city, territoryName, sectorValue, priorityValue] =
      columns.map((value) => value.trim());
    const sector = sectorValue ? sectorAliases[normalize(sectorValue)] ?? sectorValue : null;
    const territoryId = territoryName ? territoryIdByName.get(normalize(territoryName)) : null;
    const problem =
      !externalRef ? fr.app.csvExternalRefRequired
        : !fullName ? fr.app.csvFullNameRequired
          : !specialty ? fr.app.csvSpecialtyRequired
            : territoryName && !territoryId ? fr.app.csvTerritoryUnknown
              : sector && !["public", "private", "mixed"].includes(sector) ? fr.app.csvSectorInvalid
                : !["A", "B", "C"].includes(priorityValue) ? fr.app.csvPriorityInvalid
                  : seen.has(externalRef) ? fr.app.csvDuplicateRef
                    : null;
    if (problem) {
      rejected.set(line, problem);
      return;
    }
    seen.add(externalRef);
    accepted.push({
      line,
      external_ref: externalRef,
      full_name: fullName,
      specialty,
      city: city || null,
      territory_id: territoryId ?? null,
      sector: sector as "public" | "private" | "mixed" | null,
      priority: priorityValue as "A" | "B" | "C",
    });
  });

  const refs = accepted.map((row) => row.external_ref);
  const existingQuery = refs.length
    ? await supabase.from("doctors").select("external_ref").in("external_ref", refs)
    : { data: [], error: null };
  if (existingQuery.error) {
    console.error("Vérification des médecins existants impossible.", existingQuery.error);
    throw new Error(fr.errors.admin);
  }
  const existingRefs = new Set((existingQuery.data ?? []).map((doctor) => doctor.external_ref));
  if (accepted.length) {
    const upsert = await supabase.from("doctors").upsert(
    accepted.map((row) => ({
      external_ref: row.external_ref,
      full_name: row.full_name,
      specialty: row.specialty,
      city: row.city,
      territory_id: row.territory_id,
      sector: row.sector,
      priority: row.priority,
    })),
      { onConflict: "external_ref" },
    );
    if (upsert.error) {
      console.error("Import des médecins impossible.", upsert.error);
      for (const row of accepted) rejected.set(row.line, fr.app.csvDatabaseError);
      return [...rejected].map(([line, reason]) => ({ line, status: "rejected" as const, reason }))
        .sort((left, right) => left.line - right.line);
    }
  }
  const imported = accepted.map((row) => ({
    line: row.line,
    status: existingRefs.has(row.external_ref) ? "updated" as const : "created" as const,
  }));
  return [...imported, ...[...rejected].map(([line, reason]) => ({ line, status: "rejected" as const, reason }))]
    .sort((left, right) => left.line - right.line);
}

async function importPortfolios(
  supabase: Awaited<ReturnType<typeof createClient>>,
  rows: string[][],
): Promise<ImportResultRow[]> {
  const admin = createAdminClient();
  const [authUsers, profileQuery, doctorQuery] = await Promise.all([
    admin.auth.admin.listUsers({ page: 1, perPage: 1000 }),
    supabase.from("profiles").select("id, role").eq("role", "msr"),
    supabase.from("doctors").select("id, external_ref, is_active"),
  ]);
  if (authUsers.error || profileQuery.error || doctorQuery.error) {
    console.error("Chargement des données pour l’import portefeuille impossible.", {
      authError: authUsers.error,
      profileError: profileQuery.error,
      doctorError: doctorQuery.error,
    });
    throw new Error(fr.errors.admin);
  }
  const msrIds = new Set((profileQuery.data ?? []).map((profile) => profile.id));
  const profileIdByEmail = new Map<string, string>();
  for (const authUser of authUsers.data.users ?? []) {
    if (authUser.email && msrIds.has(authUser.id)) {
      profileIdByEmail.set(normalize(authUser.email), authUser.id);
    }
  }
  const doctorByRef = new Map<string, { id: string; external_ref: string | null; is_active: boolean }>();
  for (const doctor of doctorQuery.data ?? []) {
    if (doctor.external_ref) {
      doctorByRef.set(doctor.external_ref, doctor);
    }
  }
  const seen = new Set<string>();
  const accepted: {
    line: number;
    msr_id: string;
    doctor_id: string;
    visit_frequency_days: number | null;
  }[] = [];
  const rejected = new Map<number, string>();
  rows.forEach((columns, index) => {
    const line = index + 2;
    if (columns.every((value) => !value.trim())) return;
    if (columns.length !== 3) {
      rejected.set(line, fr.app.csvColumnCount);
      return;
    }
    const [email, externalRef, frequencyValue] = columns.map((value) => value.trim());
    const msrId = profileIdByEmail.get(normalize(email));
    const doctor = doctorByRef.get(externalRef);
    const frequency = frequencyValue ? Number(frequencyValue) : null;
    const key = `${msrId ?? ""}:${doctor?.id ?? ""}`;
    const problem =
      !email ? fr.app.csvMsrEmailRequired
        : !msrId ? fr.app.csvMsrUnknown
          : !externalRef ? fr.app.csvExternalRefRequired
            : !doctor ? fr.app.csvDoctorUnknown
              : !doctor.is_active ? fr.app.csvDoctorInactive
                : frequencyValue && (!Number.isInteger(frequency) || (frequency ?? 0) <= 0) ? fr.app.csvFrequencyInvalid
                  : seen.has(key) ? fr.app.csvDuplicatePortfolio
                    : null;
    if (problem) {
      rejected.set(line, problem);
      return;
    }
    seen.add(key);
    accepted.push({
      line,
      msr_id: msrId!,
      doctor_id: doctor!.id,
      visit_frequency_days: frequency,
    });
  });

  const msrIdList = [...new Set(accepted.map((row) => row.msr_id))];
  const doctorIdList = [...new Set(accepted.map((row) => row.doctor_id))];
  const existingQuery = msrIdList.length && doctorIdList.length
    ? await supabase.from("msr_doctors").select("msr_id, doctor_id").in("msr_id", msrIdList).in("doctor_id", doctorIdList)
    : { data: [], error: null };
  if (existingQuery.error) {
    console.error("Vérification des portefeuilles existants impossible.", existingQuery.error);
    throw new Error(fr.errors.admin);
  }
  const existing = new Set((existingQuery.data ?? []).map((row) => `${row.msr_id}:${row.doctor_id}`));
  if (accepted.length) {
    const upsert = await supabase.from("msr_doctors").upsert(
      accepted.map((row) => ({
        msr_id: row.msr_id,
        doctor_id: row.doctor_id,
        visit_frequency_days: row.visit_frequency_days,
      })),
      { onConflict: "msr_id,doctor_id" },
    );
    if (upsert.error) {
      console.error("Import des portefeuilles impossible.", upsert.error);
      for (const row of accepted) rejected.set(row.line, fr.app.csvDatabaseError);
      return [...rejected].map(([line, reason]) => ({ line, status: "rejected" as const, reason }))
        .sort((left, right) => left.line - right.line);
    }
  }
  const imported = accepted.map((row) => ({
    line: row.line,
    status: existing.has(`${row.msr_id}:${row.doctor_id}`) ? "updated" as const : "created" as const,
  }));
  return [...imported, ...[...rejected].map(([line, reason]) => ({ line, status: "rejected" as const, reason }))]
    .sort((left, right) => left.line - right.line);
}

function parseCsv(source: string) {
  const records: string[][] = [];
  let record: string[] = [];
  let field = "";
  let quoted = false;
  let quoteClosed = false;
  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    if (quoted) {
      if (char === '"' && source[index + 1] === '"') {
        field += '"';
        index += 1;
      } else if (char === '"') {
        quoted = false;
        quoteClosed = true;
      } else {
        field += char;
      }
    } else if (char === '"' && field.length === 0) {
      quoted = true;
    } else if (char === '"' || (quoteClosed && char !== "," && char !== "\n" && char !== "\r" && !/\s/.test(char))) {
      throw new Error(fr.app.csvMalformed);
    } else if (char === ",") {
      record.push(field);
      field = "";
      quoteClosed = false;
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && source[index + 1] === "\n") index += 1;
      record.push(field);
      if (record.some((value) => value.trim())) records.push(record);
      record = [];
      field = "";
      quoteClosed = false;
    } else {
      field += char;
    }
  }
  if (quoted) throw new Error(fr.app.csvMalformed);
  record.push(field);
  if (record.some((value) => value.trim())) records.push(record);
  return records.map((row) => row.map((value) => value.trim()));
}

function sameColumns(actual: string[], expected: string[]) {
  return actual.length === expected.length &&
    actual.every((value, index) => value.replace(/^\uFEFF/, "") === expected[index]);
}

function normalize(value: string) {
  return value.trim().toLocaleLowerCase("fr");
}
