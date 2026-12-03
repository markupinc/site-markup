"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { capturarAtribuicao } from "@/lib/tracking/atribuicao";

// Guarda UTMs e IDs de clique (gclid etc.) por 90 dias para os formulários (ver lib/tracking/atribuicao).
export default function UtmCapture() {
  const pathname = usePathname();
  useEffect(() => {
    capturarAtribuicao();
  }, [pathname]);
  return null;
}
