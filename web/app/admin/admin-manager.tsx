"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { fr } from "@/lib/i18n";
import { createClient } from "@/lib/supabase/browser";
import type {
  DashboardCategory,
  DashboardProduct,
  DashboardSegment,
} from "@/lib/dashboard";

export type AdminUser = {
  id: string;
  email: string;
  full_name: string;
  role: "msr" | "manager" | "marketing" | "pharmacovigilance" | "admin";
  region: string | null;
  manager_id: string | null;
  territory_id: string | null;
};

const roles: { value: AdminUser["role"]; label: string }[] = [
  { value: "msr", label: fr.app.roleMsr },
  { value: "manager", label: fr.app.roleManager },
  { value: "marketing", label: fr.app.roleMarketing },
  { value: "pharmacovigilance", label: fr.app.rolePharmacovigilance },
  { value: "admin", label: fr.app.roleAdmin },
];

export function AdminManager({
  categories,
  products,
  segments,
  users,
}: {
  categories: (DashboardCategory & { id: string; active: boolean })[];
  products: (DashboardProduct & { active: boolean })[];
  segments: DashboardSegment[];
  users: AdminUser[];
}) {
  const router = useRouter();
  const [notice, setNotice] = useState("");

  async function addProduct(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const brand = String(form.get("brand") ?? "").trim().toLocaleUpperCase("fr-FR");
    const segmentId = String(form.get("segmentId") ?? "");
    if (!brand || !segmentId) {
      setNotice(fr.app.adminInputHint);
      return;
    }

    try {
      const { error } = await createClient().from("products").insert({
        name: brand,
        brand,
        segment_id: segmentId,
        form_hint: String(form.get("formHint") ?? "").trim(),
        presentations: parsePresentations(String(form.get("presentations") ?? "")),
      });
      if (error) throw error;
      formElement.reset();
      setNotice(fr.app.productCreated);
      router.refresh();
    } catch (error) {
      console.error("Ajout du produit impossible.", error);
      setNotice(fr.errors.admin);
    }
  }

  async function updateProduct(
    event: FormEvent<HTMLFormElement>,
    productId: string,
  ) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const brand = String(form.get("brand") ?? "").trim().toLocaleUpperCase("fr-FR");
    const segmentId = String(form.get("segmentId") ?? "");
    if (!brand || !segmentId) {
      setNotice(fr.app.adminInputHint);
      return;
    }

    try {
      const { error } = await createClient()
        .from("products")
        .update({
          name: brand,
          brand,
          segment_id: segmentId,
          form_hint: String(form.get("formHint") ?? "").trim(),
          presentations: parsePresentations(String(form.get("presentations") ?? "")),
        })
        .eq("id", productId);
      if (error) throw error;
      setNotice(fr.app.administrationSaved);
      router.refresh();
    } catch (error) {
      console.error("Mise à jour du produit impossible.", error);
      setNotice(fr.errors.admin);
    }
  }

  async function addSegment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const name = String(form.get("name") ?? "").trim();
    if (!name) {
      setNotice(fr.app.adminInputHint);
      return;
    }
    try {
      const { error } = await createClient()
        .from("therapeutic_segments")
        .insert({ name, active: true });
      if (error) throw error;
      formElement.reset();
      setNotice(fr.app.segmentCreated);
      router.refresh();
    } catch (error) {
      console.error("Ajout du segment impossible.", error);
      setNotice(fr.errors.admin);
    }
  }

  async function updateSegment(
    event: FormEvent<HTMLFormElement>,
    segmentId: string,
  ) {
    event.preventDefault();
    const name = String(new FormData(event.currentTarget).get("name") ?? "").trim();
    if (!name) {
      setNotice(fr.app.adminInputHint);
      return;
    }
    try {
      const { error } = await createClient()
        .from("therapeutic_segments")
        .update({ name })
        .eq("id", segmentId);
      if (error) throw error;
      setNotice(fr.app.administrationSaved);
      router.refresh();
    } catch (error) {
      console.error("Mise à jour du segment impossible.", error);
      setNotice(fr.errors.admin);
    }
  }

  async function setSegmentActive(id: string, active: boolean) {
    try {
      const { error } = await createClient()
        .from("therapeutic_segments")
        .update({ active })
        .eq("id", id);
      if (error) throw error;
      setNotice(fr.app.administrationSaved);
      router.refresh();
    } catch (error) {
      console.error("Mise à jour du segment impossible.", error);
      setNotice(fr.errors.admin);
    }
  }

  async function setProductActive(id: string, active: boolean) {
    try {
      const { error } = await createClient().from("products").update({ active }).eq("id", id);
      if (error) throw error;
      setNotice(fr.app.administrationSaved);
      router.refresh();
    } catch (error) {
      console.error("Mise à jour du produit impossible.", error);
      setNotice(fr.errors.admin);
    }
  }

  async function setCategoryActive(id: string, active: boolean) {
    const { error } = await createClient().from("categories").update({ active }).eq("id", id);
    if (error) {
      console.error("Mise à jour de la catégorie impossible.", error);
      setNotice(fr.errors.admin);
      return;
    }
    setNotice(fr.app.categoryUpdated);
    router.refresh();
  }

  return (
    <div className="space-y-8">
      <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6">
        <h2 className="text-lg font-semibold text-slate-900">{fr.app.usersTitle}</h2>
        <details className="mt-4 rounded-xl border border-slate-200 p-4">
          <summary className="cursor-pointer font-semibold text-teal-800">
            {fr.app.addUserTitle}
          </summary>
          <NewUserForm users={users} onCreated={() => {
            setNotice(fr.app.userCreated);
            router.refresh();
          }} />
        </details>
        <div className="mt-4 divide-y divide-slate-200">
          {users.map((user) => (
            <AdminUserRow
              key={user.id}
              managers={users.filter((candidate) => candidate.role === "manager")}
              onSaved={() => {
                setNotice(fr.app.userUpdated);
                router.refresh();
              }}
              user={user}
            />
          ))}
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6">
        <h2 className="text-lg font-semibold text-slate-900">{fr.app.productsTitle}</h2>
        <form className="mt-4 grid gap-3 sm:grid-cols-2" onSubmit={addProduct}>
          <TextInput label={fr.app.productName} name="brand" required />
          <SegmentSelect segments={segments} />
          <TextInput label={fr.app.productForm} name="formHint" />
          <label className="text-sm font-medium text-slate-700">
            {fr.app.productPresentations}
            <input
              className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 px-3"
              name="presentations"
              placeholder={fr.app.productPresentationsHint}
            />
          </label>
          <button className="min-h-11 rounded-lg bg-teal-800 px-4 font-semibold text-white sm:col-span-2" type="submit">
            {fr.app.productAdd}
          </button>
        </form>
        <ul className="mt-4 divide-y divide-slate-100">
          {products.map((product) => (
            <li className="flex items-start justify-between gap-4 py-3" key={product.id}>
              <details className="min-w-0 flex-1">
                <summary className="cursor-pointer font-medium text-slate-800">
                  {product.brand}
                  {product.segment_name ? ` — ${product.segment_name}` : ""}
                </summary>
                <form
                  className="mt-3 grid gap-3 rounded-xl bg-slate-50 p-4 sm:grid-cols-2"
                  onSubmit={(event) => void updateProduct(event, product.id)}
                >
                  <TextInput defaultValue={product.brand} label={fr.app.productName} name="brand" required />
                  <SegmentSelect segments={segments} selected={product.segment_id ?? ""} />
                  <TextInput defaultValue={product.form_hint ?? ""} label={fr.app.productForm} name="formHint" />
                  <label className="text-sm font-medium text-slate-700">
                    {fr.app.productPresentations}
                    <input
                      className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 px-3"
                      defaultValue={product.presentations.join(" | ")}
                      name="presentations"
                    />
                  </label>
                  <button className="min-h-10 rounded-lg bg-teal-800 px-3 text-sm font-semibold text-white sm:col-span-2" type="submit">
                    {fr.app.saveChanges}
                  </button>
                </form>
              </details>
              <button
                aria-pressed={product.active}
                className="min-h-10 rounded-lg border border-slate-300 px-3 text-sm text-slate-700"
                onClick={() => void setProductActive(product.id, !product.active)}
                type="button"
              >
                {product.active ? fr.app.productActive : fr.app.productArchived}
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6">
        <h2 className="text-lg font-semibold text-slate-900">{fr.app.segmentsTitle}</h2>
        <form className="mt-4 flex flex-col gap-3 sm:flex-row" onSubmit={addSegment}>
          <TextInput label={fr.app.segmentName} name="name" required />
          <button className="min-h-11 self-end rounded-lg bg-teal-800 px-4 font-semibold text-white" type="submit">
            {fr.app.segmentAdd}
          </button>
        </form>
        <ul className="mt-4 divide-y divide-slate-100">
          {segments.map((segment) => (
            <li className="flex items-center justify-between gap-4 py-3" key={segment.id}>
              <form
                className="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row"
                onSubmit={(event) => void updateSegment(event, segment.id)}
              >
                <input
                  aria-label={fr.app.segmentName}
                  className="min-h-10 min-w-0 flex-1 rounded-lg border border-slate-300 px-3"
                  defaultValue={segment.name}
                  name="name"
                  required
                />
                <button className="min-h-10 rounded-lg border border-slate-300 px-3 text-sm text-slate-700" type="submit">
                  {fr.app.saveChanges}
                </button>
              </form>
              <button
                aria-pressed={segment.active}
                className="min-h-10 rounded-lg border border-slate-300 px-3 text-sm text-slate-700"
                onClick={() => void setSegmentActive(segment.id, !segment.active)}
                type="button"
              >
                {segment.active ? fr.app.segmentActive : fr.app.productArchived}
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6">
        <h2 className="text-lg font-semibold text-slate-900">{fr.app.categoriesTitle}</h2>
        <ul className="mt-3 divide-y divide-slate-100">
          {categories.map((category) => (
            <li className="flex items-center justify-between gap-4 py-3" key={category.id}>
              <div>
                <p className="font-medium text-slate-800">{category.label_fr}</p>
              </div>
              <button
                aria-pressed={category.active}
                className={`min-h-10 rounded-lg border px-3 text-sm ${
                  category.active
                    ? "border-teal-700 text-teal-800"
                    : "border-slate-300 text-slate-500"
                }`}
                onClick={() => void setCategoryActive(category.id, !category.active)}
                type="button"
              >
                {category.active ? fr.app.categoryActive : fr.app.productArchived}
              </button>
            </li>
          ))}
        </ul>
      </section>
      {notice && <p aria-live="polite" className="text-sm text-slate-600">{notice}</p>}
    </div>
  );
}

function NewUserForm({
  onCreated,
  users,
}: {
  onCreated: () => void;
  users: AdminUser[];
}) {
  const [role, setRole] = useState<AdminUser["role"]>("msr");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const managers = users.filter((user) => user.role === "manager");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    setSaving(true);
    setMessage("");
    const form = new FormData(formElement);
    const payload = {
      email: String(form.get("email") ?? ""),
      fullName: String(form.get("fullName") ?? ""),
      password: String(form.get("password") ?? ""),
      region: String(form.get("region") ?? ""),
      role,
      managerId: String(form.get("managerId") ?? ""),
    };

    try {
      const response = await fetch("/api/admin/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!response.ok) {
        const result = (await response.json()) as { error?: string };
        setMessage(result.error ?? fr.errors.userCreate);
        return;
      }
      formElement.reset();
      setMessage(fr.app.userCreated);
      onCreated();
    } catch (error) {
      console.error("Création de l’utilisateur impossible.", error);
      setMessage(fr.errors.userCreate);
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="mt-4 grid gap-3 sm:grid-cols-2" onSubmit={submit}>
      <TextInput autoComplete="email" label={fr.app.userEmail} name="email" type="email" />
      <TextInput label={fr.app.userName} name="fullName" />
      <TextInput
        autoComplete="new-password"
        label={`${fr.app.userPassword} (${fr.app.passwordRequirement})`}
        minLength={12}
        name="password"
        type="password"
      />
      <TextInput label={fr.app.userRegion} name="region" />
      <label className="text-sm font-medium text-slate-700">
        {fr.app.userRole}
        <select
          className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3"
          onChange={(event) => setRole(event.target.value as AdminUser["role"])}
          value={role}
        >
          {roles.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
        </select>
      </label>
      {role === "msr" && (
        <label className="text-sm font-medium text-slate-700">
          {fr.app.userManager}
          <select className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3" name="managerId">
            <option value="">{fr.app.filterAll}</option>
            {managers.map((manager) => <option key={manager.id} value={manager.id}>{manager.full_name}</option>)}
          </select>
        </label>
      )}
      <button className="min-h-11 rounded-lg bg-teal-800 px-4 font-semibold text-white disabled:opacity-60 sm:col-span-2" disabled={saving} type="submit">
        {saving ? fr.app.correctionSaving : fr.app.userCreate}
      </button>
      {message && <p aria-live="polite" className="text-sm text-slate-600 sm:col-span-2">{message}</p>}
    </form>
  );
}

function AdminUserRow({
  managers,
  onSaved,
  user,
}: {
  managers: AdminUser[];
  onSaved: () => void;
  user: AdminUser;
}) {
  const [role, setRole] = useState<AdminUser["role"]>(user.role);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setMessage("");
    const form = new FormData(event.currentTarget);
    const payload = {
      fullName: String(form.get("fullName") ?? ""),
      role,
      region: String(form.get("region") ?? ""),
      managerId: String(form.get("managerId") ?? ""),
    };
    try {
      const response = await fetch(`/api/admin/users/${user.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!response.ok) {
        const result = (await response.json()) as { error?: string };
        setMessage(result.error ?? fr.errors.admin);
        return;
      }
      setMessage(fr.app.userUpdated);
      onSaved();
    } catch (error) {
      console.error(`Mise à jour de ${user.email} impossible.`, error);
      setMessage(fr.errors.admin);
    } finally {
      setSaving(false);
    }
  }

  return (
    <details className="py-3">
      <summary className="cursor-pointer">
        <span className="font-medium text-slate-900">{user.full_name}</span>
        <span className="ml-2 text-sm text-slate-500">{user.email}</span>
        <span className="ml-2 text-xs text-teal-800">
          {roles.find((item) => item.value === user.role)?.label}
        </span>
      </summary>
      <form className="mt-3 grid gap-3 rounded-xl bg-slate-50 p-4 sm:grid-cols-2" onSubmit={submit}>
        <TextInput defaultValue={user.full_name} label={fr.app.userName} name="fullName" />
        <TextInput defaultValue={user.region ?? ""} label={fr.app.userRegion} name="region" />
        <label className="text-sm font-medium text-slate-700">
          {fr.app.userRole}
          <select className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3" onChange={(event) => setRole(event.target.value as AdminUser["role"])} value={role}>
            {roles.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
          </select>
        </label>
        {role === "msr" && (
          <label className="text-sm font-medium text-slate-700">
            {fr.app.userManager}
            <select className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3" defaultValue={user.manager_id ?? ""} name="managerId">
              <option value="">{fr.app.filterAll}</option>
              {managers.map((manager) => <option key={manager.id} value={manager.id}>{manager.full_name}</option>)}
            </select>
          </label>
        )}
        <button className="min-h-11 rounded-lg bg-teal-800 px-4 font-semibold text-white disabled:opacity-60 sm:col-span-2" disabled={saving} type="submit">
          {saving ? fr.app.correctionSaving : fr.app.userSave}
        </button>
        {message && <p aria-live="polite" className="text-sm text-slate-600 sm:col-span-2">{message}</p>}
      </form>
    </details>
  );
}

function TextInput({
  autoComplete,
  defaultValue,
  label,
  minLength,
  name,
  required,
  type = "text",
}: {
  autoComplete?: string;
  defaultValue?: string;
  label: string;
  minLength?: number;
  name: string;
  required?: boolean;
  type?: "email" | "password" | "text";
}) {
  return (
    <label className="text-sm font-medium text-slate-700">
      {label}
      <input
        autoComplete={autoComplete}
        className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3"
        defaultValue={defaultValue}
        minLength={minLength}
        name={name}
        required={required ?? (name === "email" || name === "fullName" || name === "password")}
        type={type}
      />
    </label>
  );
}

function SegmentSelect({
  segments,
  selected = "",
}: {
  segments: DashboardSegment[];
  selected?: string;
}) {
  return (
    <label className="text-sm font-medium text-slate-700">
      {fr.app.therapeuticSegment}
      <select
        className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3"
        defaultValue={selected}
        name="segmentId"
        required
      >
        <option value="">{fr.app.segmentChoose}</option>
        {segments.map((segment) => (
          <option key={segment.id} value={segment.id}>
            {segment.name}{segment.active ? "" : ` (${fr.app.segmentInactive})`}
          </option>
        ))}
      </select>
    </label>
  );
}

function parsePresentations(value: string) {
  return value.split("|").map((item) => item.trim()).filter(Boolean);
}
