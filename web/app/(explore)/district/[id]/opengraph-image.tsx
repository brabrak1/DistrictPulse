import { ImageResponse } from "next/og";
import { districtById, districts } from "@/lib/districts";
import { joinNames } from "@/lib/format";
import { memberFor, TITLE } from "@/lib/legislators";
import { OG_SIZE, OgFrame } from "@/lib/og";

export const alt = "District Pulse summary card for a California district";
export const size = OG_SIZE;
export const contentType = "image/png";

export function generateStaticParams() {
  return districts.map((d) => ({ id: d.id }));
}

export default async function Image({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const d = districtById[id];
  const m = d ? memberFor(id) : null;
  const who =
    d && m?.name
      ? `${TITLE[d.chamber]}${m.status === "elect" ? "-elect" : ""}: ${m.name}${m.party ? ` (${m.party[0]})` : ""}`
      : d && m?.status === "vacant"
        ? "Seat vacant"
        : null;
  const counties = d ? joinNames(d.counties.map((c) => c.name)) : "";
  return new ImageResponse(
    <OgFrame
      label={d ? d.label : "California"}
      title={d ? d.name : "District not found"}
      lines={[
        who,
        counties
          ? `${counties} ${d!.counties.length === 1 ? "County" : "counties"}`
          : null,
      ].filter((l): l is string => !!l)}
      chips={["Unemployment", "Rent", "Housing"]}
    />,
    size,
  );
}
