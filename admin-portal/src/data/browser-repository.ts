import type { AdminRecord, AdminRepository, Workspace } from "@/domain/admin";
import { canEdit, canView, registers, staff, statusTone, validateRecord } from "@/domain/registers";
import { defaultMembershipLevels, demoWorkspace } from "./fixtures";

const storageKey = "aipq-admin-demo-v1";
const changedEvent = "aipq-admin-workspace-change";
let cachedSource: string | null = null;
let snapshot = demoWorkspace;

function getSnapshot() {
  try {
    const source = localStorage.getItem(storageKey);
    if (source !== cachedSource) {
      cachedSource = source;
      snapshot = source ? JSON.parse(source) as Workspace : demoWorkspace;
    }
  } catch {
    // Keep the current preview available when browser storage is restricted.
  }
  return snapshot;
}

function persist(next: Workspace) {
  snapshot = next;
  try {
    const source = JSON.stringify(next);
    localStorage.setItem(storageKey, source);
    cachedSource = source;
  } catch {
    // The in-memory preview remains usable until the tab reloads.
  }
  window.dispatchEvent(new Event(changedEvent));
}

export const adminRepository: AdminRepository = {
  getSnapshot,
  getServerSnapshot: () => demoWorkspace,
  subscribe(listener) {
    function handleStorage(event: StorageEvent) {
      if (event.key === storageKey || event.key === null) listener();
    }
    window.addEventListener(changedEvent, listener);
    window.addEventListener("storage", handleStorage);
    return () => {
      window.removeEventListener(changedEvent, listener);
      window.removeEventListener("storage", handleStorage);
    };
  },
  async execute(action) {
    const current = getSnapshot();
    if (action.type === "switch-role") {
      persist({ ...current, role: action.role });
      return;
    }

    const actor = staff.find((account) => account.role === current.role)!.name;
    const baseEvent = { id: crypto.randomUUID(), actor, at: new Date().toISOString() };

    if (action.type === "add-membership-level") {
      if (!canEdit(current.role, "memberships")) throw new Error("Your demo role cannot add membership levels.");
      const { name, designation } = action.level;
      if (!name || !/^[FA][A-Z0-9]+$/.test(designation)) throw new Error("Enter a level name and a designation beginning in F or A.");
      const existing = current.membershipLevels ?? [];
      if ([...defaultMembershipLevels, ...existing].some((level) => level.name === name)) throw new Error("That membership level already exists.");
      persist({ ...current, membershipLevels: [...existing, action.level], activity: [{
        ...baseEvent, action: "Membership level added", description: name, reference: designation, tone: "blue",
      }, ...current.activity] });
      return;
    }

    if (action.type === "import") {
      if (!canView(current.role, "bulk-import")) throw new Error("Your demo role cannot import certificates.");
      const certificates = [...current.records.certificates];
      const staged = { ...current, records: { ...current.records, certificates } };
      for (const input of action.inputs) {
        const error = validateRecord(staged, "certificates", input);
        if (error) throw new Error(`${input.reference}: ${error}`);
        certificates.unshift({ ...input, id: crypto.randomUUID() });
      }
      persist({
        ...staged,
        activity: [{
          ...baseEvent, action: "Certificates imported", reference: `${action.inputs.length} records`,
          description: "Certificates added from a CSV file.", tone: "blue",
        }, ...current.activity],
      });
      return;
    }

    if (action.type === "delete") {
      const { register, id, confirmation } = action;
      if (!canEdit(current.role, register)) throw new Error("Your demo role cannot delete records from this register.");
      if (confirmation.trim() !== "confirm") throw new Error("Type confirm to delete this record.");
      const record = current.records[register].find((item) => item.id === id);
      if (!record) throw new Error("This record is no longer available.");
      persist({
        ...current,
        records: { ...current.records, [register]: current.records[register].filter((item) => item.id !== id) },
        activity: [{ ...baseEvent, reference: record.reference, action: `${registers[register].singular} deleted`,
          description: record.name, tone: "red" }, ...current.activity],
      });
      return;
    }

    const { register, input, id } = action;
    if (!canEdit(current.role, register) || (!id && !registers[register].create)) {
      throw new Error("Your demo role cannot make this change.");
    }
    const previous = current.records[register].find((record) => record.id === id);
    if (id && !previous) throw new Error("This record is no longer available.");
    const error = validateRecord(current, register, input, id);
    if (error) throw new Error(error);

    const record: AdminRecord = { ...input, id: id ?? crypto.randomUUID() };
    const updated = id
      ? current.records[register].map((item) => item.id === id ? record : item)
      : [record, ...current.records[register]];
    const label = registers[register].singular;
    const created = register === "certificates" ? "issued" : "added";
    persist({
      ...current,
      records: { ...current.records, [register]: updated },
      activity: [{
        ...baseEvent,
        reference: record.reference,
        action: previous ? `${label} updated` : `${label} ${created}`,
        description: previous && previous.status !== record.status
          ? `${record.name} · ${previous.status} → ${record.status}`
          : record.name,
        tone: statusTone(record.status),
      }, ...current.activity],
    });
  },
};
