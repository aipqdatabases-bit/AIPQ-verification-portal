import {
  Award, BookOpen, Building2, ClipboardList, FileUp, LayoutDashboard, Shield, ShieldAlert, ShieldCheck, Users, UserRoundCog,
} from "lucide-react";
import type { Section } from "@/domain/admin";

export const navigation = {
  overview: { title: "Overview", icon: LayoutDashboard },
  verify: { title: "Verify a record", icon: ShieldCheck },
  certificates: { title: "Certificates", icon: Award },
  centres: { title: "Learning centres", icon: Building2 },
  memberships: { title: "Memberships", icon: Users },
  programmes: { title: "Programmes", icon: BookOpen },
  reports: { title: "Fraud reports", icon: ShieldAlert },
  "bulk-import": { title: "Bulk import", icon: FileUp },
  audit: { title: "Audit log", icon: ClipboardList },
  team: { title: "Users & roles", icon: UserRoundCog },
  system: { title: "System & security", icon: Shield },
};

export const navigationGroups: { label: string; sections: Section[] }[] = [
  { label: "REGISTERS", sections: ["certificates", "centres", "memberships", "programmes"] },
  { label: "OPERATIONS", sections: ["reports", "bulk-import", "audit", "team", "system"] },
];
