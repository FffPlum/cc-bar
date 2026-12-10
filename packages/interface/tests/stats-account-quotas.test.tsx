import { act, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import accountsFixture from "../../host-api/fixtures/window-accounts.json";
import usageFixture from "../../host-api/fixtures/window-usage.json";
import type {
  QuotaAccount,
  QuotaLimit,
  UsageService,
} from "@ccbar/host-api/window";
import { windowDTOValidators } from "@ccbar/host-api/window";
import { QuotaAnalyticsPage } from "@/features/stats/quota-analytics-page";
import { DashboardQueryScope } from "@/features/stats/dashboard-query";
import { HostProvider } from "@/host/host-context";
import { LanguageProvider } from "@/lib/i18n";
import { bootstrap, makeAPI, settings } from "./fixtures";

const baseAccount = windowDTOValidators.quotaAccounts.parse(
  accountsFixture,
  "fixture",
).accounts[0]!;
const visibleServices: UsageService[] = [
  "codex",
  "antigravity",
  "cursor",
  "dsh",
];
const sessions: ReturnType<typeof makeAPI>[] = [];
afterEach(() => sessions.splice(0).forEach((session) => session.close()));

function limit(
  id: string,
  kind: QuotaLimit["kind"],
  usedPercent: number,
): QuotaLimit {
  return {
    id,
    kind,
    displayName: id,
    usedPercent,
    active: null,
    resetsAt: null,
    windowSeconds: null,
  };
}
function snapshot(...limits: QuotaLimit[]) {
  return {
    limits,
    fetchedAt: "2026-12-01T08:00:00Z",
    planType: null,
    unlimited: null,
  };
}
function renderAccounts(accounts: QuotaAccount[]) {
  const session = makeAPI();
  sessions.push(session);
  const result = { ...accountsFixture, accounts };
  session.transport.handler = (request) => {
    switch (request.method) {
      case "window.bootstrap":
        return { ...bootstrap, visibleUsageServices: visibleServices };
      case "window.settings.get":
        return settings;
      case "quota.accounts":
        return result;
      case "quota.analytics": {
        const account = result.accounts.find(
          (item) => item.id === request.params.accountID,
        );
        return {
          ...usageFixture["quota.analytics"],
          account,
          window: null,
          cycles: [],
        };
      }
      default:
        throw new Error(request.method);
    }
  };
  render(
    <LanguageProvider language="en">
      <HostProvider api={session.api}>
        <DashboardQueryScope>
          <QuotaAnalyticsPage visibleServices={visibleServices} />
        </DashboardQueryScope>
      </HostProvider>
    </LanguageProvider>,
  );
  return { result, transport: session.transport };
}

it("shows the signed-in quota on the card and follows quota and login changes", async () => {
  const { result, transport } = renderAccounts([
    {
      ...baseAccount,
      name: "Personal",
      plan: "Pro",
      snapshot: snapshot(
        limit("Session", "fiveHour", 99),
        limit("Week", "weekly", 12),
      ),
    },
  ]);
  const card = await screen.findByRole("region", { name: "Personal" });
  expect(await within(card).findByText("12.0%")).toBeTruthy();
  expect(within(card).queryByText("99.0%")).toBeNull();
  result.accounts = [
    { ...result.accounts[0]!, snapshot: snapshot(limit("Week", "weekly", 0)) },
  ];
  await act(async () => transport.emit(["quota"]));
  expect(await within(card).findByText("0.0%")).toBeTruthy();
  expect(within(card).queryByText("12.0%")).toBeNull();
  result.accounts = [
    { ...result.accounts[0]!, name: "Second login", snapshot: null },
  ];
  await act(async () => transport.emit(["authorizations"]));
  const second = await screen.findByRole("region", { name: "Second login" });
  expect(within(second).getByText("Quota unavailable")).toBeTruthy();
  expect(within(second).queryByText("0.0%")).toBeNull();
  result.accounts = [{ ...result.accounts[0]!, current: false }];
  await act(async () => transport.emit(["authorizations"]));
  await waitFor(() =>
    expect(screen.queryByRole("region", { name: "Second login" })).toBeNull(),
  );
});

it("shows named windows and wallet balances without querying cycle history", async () => {
  const { transport } = renderAccounts([
    {
      ...baseAccount,
      id: "agy",
      name: "Work",
      service: "antigravity",
      snapshot: snapshot(
        limit("Gemini 5H", "fiveHour", 81),
        limit("Claude 5H", "fiveHour", 14),
      ),
    },
    {
      ...baseAccount,
      id: "cursor",
      name: "Editor",
      service: "cursor",
      snapshot: { ...snapshot(), unlimited: true },
    },
    {
      ...baseAccount,
      id: "wallet",
      name: "Travel",
      service: "deepSeek",
      kind: "deepSeek",
      current: false,
      balance: {
        available: true,
        fetchedAt: "2026-12-01T08:00:00Z",
        wallets: [
          {
            currency: "CNY",
            total: "20",
            toppedUp: "20",
            granted: "0",
            displayTotal: "¥20",
          },
        ],
      },
    },
  ]);
  const work = within(await screen.findByRole("region", { name: "Work" }));
  expect(work.getByText("Gemini 5H")).toBeTruthy();
  expect(work.getByText("81.0%")).toBeTruthy();
  expect(work.getByText("Claude 5H")).toBeTruthy();
  expect(work.getByText("14.0%")).toBeTruthy();
  expect(
    within(screen.getByRole("region", { name: "Travel" })).getByText(/¥20/),
  ).toBeTruthy();
  expect(
    within(screen.getByRole("region", { name: "Editor" })).getByText(
      "Unlimited quota",
    ),
  ).toBeTruthy();
  expect(
    transport.requests.some((request) => request.method === "quota.analytics"),
  ).toBe(false);
});
