"use client";

import { SessionProvider } from "next-auth/react";
import ProductTelemetry from "./ProductTelemetry";

export default function Providers({ children }: { children: React.ReactNode }) {
  return <SessionProvider><ProductTelemetry />{children}</SessionProvider>;
}
