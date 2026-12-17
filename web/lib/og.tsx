/** Shared layout for social preview images (1200x630, colors from the design tokens). */
import type { ReactNode } from "react";

export const OG_SIZE = { width: 1200, height: 630 };

const C = {
  page: "#f4f5f7",
  card: "#ffffff",
  text: "#16191f",
  secondary: "#4a505c",
  border: "#e3e5e9",
  accent: "#1f5fcc",
};

export function OgFrame({
  label,
  title,
  lines,
  chips,
}: {
  label: string;
  title: string;
  lines: string[];
  chips?: string[];
}): ReactNode {
  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        background: C.page,
        padding: 48,
      }}
    >
      <div
        style={{
          flex: 1,
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          background: C.card,
          border: `1px solid ${C.border}`,
          borderRadius: 12,
          padding: 48,
        }}
      >
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div
            style={{
              fontSize: 24,
              letterSpacing: 2,
              textTransform: "uppercase",
              color: C.secondary,
              fontWeight: 600,
            }}
          >
            {label}
          </div>
          <div
            style={{
              fontSize: 72,
              lineHeight: 1.1,
              color: C.text,
              fontWeight: 700,
              marginTop: 16,
            }}
          >
            {title}
          </div>
          {lines.map((l) => (
            <div
              key={l}
              style={{
                fontSize: 32,
                lineHeight: 1.4,
                color: C.secondary,
                marginTop: 16,
              }}
            >
              {l}
            </div>
          ))}
        </div>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div style={{ display: "flex", gap: 16 }}>
            {(chips ?? []).map((c) => (
              <div
                key={c}
                style={{
                  fontSize: 24,
                  padding: "8px 24px",
                  border: `1px solid ${C.border}`,
                  borderRadius: 12,
                  color: C.text,
                }}
              >
                {c}
              </div>
            ))}
          </div>
          <div style={{ fontSize: 32, fontWeight: 700, color: C.accent }}>
            District Pulse
          </div>
        </div>
      </div>
    </div>
  );
}
