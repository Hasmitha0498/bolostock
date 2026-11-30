import { expect, type APIRequestContext, type Page } from "@playwright/test";

export async function simulate(page: Page, fixtureId: string) {
  await page.goto("/entry");
  await expect(page.getByText("Development simulator", { exact: true })).toBeVisible();
  await page.getByTestId(`sim-${fixtureId}`).click();
  await page.waitForURL(/\/entry\/review\//);
}

export async function confirm(page: Page) {
  await page.getByTestId("confirm-save").click();
  await expect(page.getByRole("heading", { name: "Saved. Your stock is updated." })).toBeVisible();
}

export async function balanceOf(request: APIRequestContext, code: string): Promise<string> {
  const res = await request.get("/api/products");
  const json = await res.json();
  return json.data.products.find((p: { code: string }) => p.code === code).balance;
}
