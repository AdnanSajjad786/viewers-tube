"use client";

import { PwaInstallButton } from "@/components/pwa-install-button";

export function HomepageInstallLink() {
  return (
    <div className="flex justify-center py-3">
      <PwaInstallButton />
    </div>
  );
}
