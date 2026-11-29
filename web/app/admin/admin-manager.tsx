"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { fr } from "@/lib/i18n";
import { createClient } from "@/lib/supabase/browser";
import type { DashboardCategory, DashboardProduct } from "@/lib/dashboard";

export type AdminUser = {
  id: string;
  email: string;
  full_name: string;
  role: "msr" | "manager" | "marketing" | "pharmacovigilance" | "admin";
  region: string | null;
  manager_id: string | null;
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
  users,
}: {
  categories: (DashboardCategory & { id: string; active: boolean })[];
  products: (DashboardProduct & { active: boolean })[];
  users: AdminUser[];
}) {
  const router = useRouter();
  const [notice, setNotice] = useState("");

  async function addProduct(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const name = String(form.get("name") ?? "").trim();
    if (!name) return;

    const { error } = await createClient().from("products").insert({ name });
    if (error) {
      console.error("Ajout du produit impossible.", error);
      setNotice(fr.errors.admin);
      return;
    }
    formElement.reset();
    setNotice(fr.app.productCreated);
    router.refresh();
  }

  async function setProductActive(id: string, active: boolean) {
    const { error } = await createClient().from("products").update({ active }).eq("id", id);
    if (error) {
      console.error("Mise à jour du produit impossible.", error);
      setNotice(fr.errors.admin);
      return;
    }
    setNotice(fr.app.administrationSaved);
    router.refresh();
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
        <form className="mt-4 flex flex-col gap-3 sm:flex-row" onSubmit={addProduct}>
          <label className="flex-1 text-sm font-medium text-slate-700">
            {fr.app.productName}
            <input
              className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 px-3"
              maxLength={120}
              name="name"
              required
            />
          </label>
          <button className="min-h-11 self-end rounded-lg bg-teal-800 px-4 font-semibold text-white" type="submit">
            {fr.app.productAdd}
          </button>
        </form>
        <ul className="mt-4 divide-y divide-slate-100">
          {products.map((product) => (
            <li className="flex items-center justify-between gap-4 py-3" key={product.id}>
              <span className="font-medium text-slate-800">{product.name}</span>
              <button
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
  type = "text",
}: {
  autoComplete?: string;
  defaultValue?: string;
  label: string;
  minLength?: number;
  name: string;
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
        required={name === "email" || name === "fullName" || name === "password"}
        type={type}
      />
    </label>
  );
}
