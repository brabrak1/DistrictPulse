import { ImageResponse } from "next/og";
import { OG_SIZE, OgFrame } from "@/lib/og";

export const alt =
  "District Pulse: maps and key numbers for California State Senate, Assembly and U.S. House districts";
export const size = OG_SIZE;
export const contentType = "image/png";

export default function Image() {
  return new ImageResponse(
    <OgFrame
      label="California districts"
      title="How is your district doing?"
      lines={[
        "Unemployment, rent, 311 requests, home insurance and housing permits for every Senate, Assembly and U.S. House district.",
      ]}
      chips={["State Senate", "Assembly", "U.S. House"]}
    />,
    size,
  );
}
