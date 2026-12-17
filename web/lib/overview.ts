/** Server-side assembly of a district's stat boxes, trend charts and map data. */
import type { DistrictViewData } from "@/components/DistrictView";
import type { OverviewBox } from "@/components/DistrictOverview";
import type { TrendChartProps } from "@/components/TrendChart";
import { acs, acsFor } from "./acs";
import type { District } from "./districts";
import { joinNames } from "./format";
import type { MetricKey } from "./metric-info";
import { housing, housingBox } from "./housing";
import { insurance, insuranceBox, INSURANCE_CAVEAT } from "./insurance";
import { ZIP_BREAKS, zipsForDistrict } from "./metrics";
import { incomeBox, povertyBox, rentBox, unemploymentBox } from "./stats";
import {
  cityNotes,
  coverageText,
  data311,
  response311Box,
  top311,
} from "./three11";
import {
  joinSeries,
  monthLabel,
  rents,
  unemployment,
  type ChartRow,
} from "./trends";

export interface Overview {
  boxes: OverviewBox[];
  charts: Partial<Record<MetricKey, TrendChartProps>>;
  view: DistrictViewData;
}

function acsRows(
  key: "poverty_rate" | "median_income",
  district: ReturnType<typeof acsFor>,
): ChartRow[] {
  if (!district) return [];
  const prev = String(acs.release.previous.year);
  const cur = String(acs.release.current.year);
  return [
    {
      month: prev,
      district: district[key].previous ?? null,
      state: acs.state[key].previous ?? null,
    },
    { month: cur, district: district[key].value, state: acs.state[key].value },
  ];
}

export function buildOverview(d: District): Overview {
  const stats = acsFor(d.id);
  const jobless = unemployment.districts[d.id];
  const rent = rents.districts[d.id];

  const boxes: OverviewBox[] = [];
  const charts: Partial<Record<MetricKey, TrendChartProps>> = {};
  const periodLabels = {
    [String(acs.release.previous.year)]: acs.release.previous.label,
    [String(acs.release.current.year)]: acs.release.current.label,
  };

  if (jobless) {
    boxes.push({
      metric: "unemployment",
      ...unemploymentBox(
        jobless,
        unemployment.state,
        d.chamber,
        unemployment.preliminary,
      ),
      districtValue: jobless.value,
      zipSource: `Estimated from California EDD city and county figures, ${monthLabel(unemployment.latest)}, for the whole ZIP code.`,
    });
    const rows = joinSeries(jobless.series, unemployment.state.series);
    const gaps = rows
      .filter((r) => r.district == null)
      .map((r) => monthLabel(r.month));
    charts.unemployment = {
      title: "Unemployment rate",
      districtLabel: d.label,
      format: "percent",
      rows,
      caption:
        `Monthly, not seasonally adjusted, so it rises and falls with the seasons. California EDD, through ${monthLabel(unemployment.latest)}` +
        `${unemployment.preliminary ? " (preliminary)" : ""}.` +
        (gaps.length
          ? ` EDD has no figures for ${joinNames(gaps)}, shown as a gap.`
          : ""),
    };
  }

  const rb = rent ? rentBox(rent, rents.state, d.chamber) : null;
  if (rb && rent?.series) {
    boxes.push({
      metric: "rent",
      ...rb,
      districtValue: rent.value ?? undefined,
      zipSource: `Zillow Observed Rent Index for this ZIP code, ${monthLabel(rents.latest)}. Data Provided by Zillow Group.`,
    });
    charts.rent = {
      title: "Typical monthly rent",
      districtLabel: d.label,
      format: "dollars",
      rows: joinSeries(rent.series, rents.state.series ?? []),
      caption: `Monthly asking rent for all home types, through ${monthLabel(rents.latest)}. Zillow Observed Rent Index; Data Provided by Zillow Group.`,
    };
  }

  const d311 = data311.districts[d.id];
  const b311 = d311 ? response311Box(d311) : null;
  if (d311 && b311) {
    boxes.push({
      metric: "response311",
      ...b311,
      districtValue: d311.response ?? undefined,
      zipSource:
        "Median days to close, requests closed in the last 90 days in the part of this ZIP code inside a city with 311 data; requests closed within an hour of opening are left out.",
    });
    const city = data311.cities[d311.primaryCity];
    charts.response311 = {
      title: "311 response time",
      districtLabel: d.label,
      compareLabel: `${city.name} citywide`,
      format: "days",
      rows: joinSeries(d311.series, city.series),
      caption:
        `Median days to close requests, by the month they were closed. ${d.label} line covers its part of ${city.name}. ` +
        `Months start once a full six months of history is available. Source: ${city.source}.`,
    };
  }

  const ins = insurance.districts[d.id];
  const insBox = ins ? insuranceBox(ins, insurance, d.chamber) : null;
  if (ins && insBox) {
    boxes.push({
      metric: "insurance",
      ...insBox,
      districtValue: ins.rate ?? undefined,
      zipSource: `California Department of Insurance, ${insurance.latest}, for the whole ZIP code. ${INSURANCE_CAVEAT}`,
    });
    charts.insurance = {
      title: "Home insurance non-renewals",
      districtLabel: d.label,
      format: "percent",
      rows: ins.series.map(([year, v], i) => ({
        month: year,
        district: v,
        state: insurance.state.series[i]?.[1] ?? null,
      })),
      caption:
        `Share of home policies up for renewal that weren\u2019t renewed, by year. California Department of Insurance, ${insurance.base}\u2013${insurance.latest}; ` +
        `${insurance.latest} is the latest year published. ${INSURANCE_CAVEAT}`,
    };
  }

  const home = housing.districts[d.id];
  const hb = home ? housingBox(home, housing) : null;
  if (hb) boxes.push({ metric: "housing", ...hb });

  const pb = stats ? povertyBox(stats, acs.state, acs.release) : null;
  if (pb) {
    boxes.push({
      metric: "poverty",
      ...pb,
      districtValue: stats!.poverty_rate.value ?? undefined,
      zipSource: `Census ACS ${acs.release.current.label} for the ZIP Code Tabulation Area.`,
    });
    charts.poverty = {
      title: "Poverty rate",
      districtLabel: d.label,
      format: "percent",
      rows: acsRows("poverty_rate", stats),
      periodLabels,
      caption:
        "Census 5-year estimates, one release a year; each covers five years of surveys. Earlier releases used different district maps, so only the two latest are shown.",
    };
  }

  const ib = stats ? incomeBox(stats, acs.state, d.chamber, acs.release) : null;
  if (ib) {
    boxes.push({
      metric: "income",
      ...ib,
      districtValue: stats!.median_income.value ?? undefined,
      zipSource: `Census ACS ${acs.release.current.label} for the ZIP Code Tabulation Area.`,
    });
    charts.income = {
      title: "Median household income",
      districtLabel: d.label,
      format: "dollars",
      rows: acsRows("median_income", stats),
      periodLabels,
      caption: `Census 5-year estimates in ${acs.release.current.year} dollars (earlier release adjusted for inflation).`,
    };
  }

  const view: DistrictViewData = {
    districtId: d.id,
    districtLabel: d.label,
    zips: zipsForDistrict(d.id),
    breaks: ZIP_BREAKS,
    metrics: boxes
      .map((b) => b.metric)
      .filter((m): m is MetricKey => m !== "housing"),
    districtValues: Object.fromEntries(
      boxes
        .filter((b) => b.districtValue != null)
        .map((b) => [b.metric, b.districtValue]),
    ),
    top311: d311 ? top311(d311) : null,
    top311Note: d311
      ? `${d311.requests14.toLocaleString("en-US")} requests in all. Covers the parts of ${d.label} in ${coverageText(d311)}; requests without a map location are left out. ${cityNotes(d311)}`.trim()
      : null,
  };

  return { boxes, charts, view };
}
