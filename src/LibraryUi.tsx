import { useEffect, useState, type ReactNode } from "react";
import { Leaf, Check } from "lucide-react";
import { type Role } from "./types";

export type Notice = (message: string) => void;
export const date = (n: number) =>
  new Date(n).toLocaleString("zh-CN", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
export function Avatar({ role, size = 44 }: { role?: Role; size?: number }) {
  return role?.avatar ? (
    <img
      className="avatar"
      style={{ width: size, height: size }}
      src={role.avatar}
      alt={role.name}
    />
  ) : (
    <span className="avatar" style={{ width: size, height: size }}>
      {role?.name.slice(0, 1) || "叶"}
    </span>
  );
}
export function Field({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
    </label>
  );
}
export function Toggle({
  label,
  value,
  onChange,
}: {
  label: string;
  value: boolean;
  onChange: (v: boolean) => void;
}) {
  const [local, setLocal] = useState(value);
  useEffect(() => setLocal(value), [value]);
  return (
    <label className="toggle">
      <input
        type="checkbox"
        checked={local}
        onChange={(e) => {
          setLocal(e.target.checked);
          onChange(e.target.checked);
        }}
      />
      <span>{label}</span>
    </label>
  );
}
export function PickRoles({
  roles,
  selected,
  onChange,
}: {
  roles: Role[];
  selected: string[];
  onChange: (s: string[]) => void;
}) {
  return (
    <div className="pick-roles">
      {roles.map((r) => (
        <button
          type="button"
          aria-label={r.name}
          className={selected.includes(r.id) ? "selected" : ""}
          key={r.id}
          onClick={() =>
            onChange(
              selected.includes(r.id)
                ? selected.filter((id) => id !== r.id)
                : [...selected, r.id],
            )
          }
        >
          <Avatar role={r} size={30} />
          {r.name}
          {selected.includes(r.id) && <Check size={14} />}
        </button>
      ))}
    </div>
  );
}
export function Empty({ children }: { children: ReactNode }) {
  return (
    <div className="empty">
      <Leaf size={32} />
      <p>{children}</p>
    </div>
  );
}
