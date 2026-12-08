"use client";

import { useSyncExternalStore } from "react";
import { adminRepository } from "./browser-repository";

export function useAdmin() {
  return useSyncExternalStore(adminRepository.subscribe, adminRepository.getSnapshot, adminRepository.getServerSnapshot);
}
