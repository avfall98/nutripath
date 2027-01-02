import assert from "node:assert/strict"
import { registerHooks } from "node:module"
import { test } from "node:test"

const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    // Next resolves this marker at build time; these tests run in plain Node.
    if (specifier === "server-only") return { url: "data:text/javascript,", shortCircuit: true }
    return nextResolve(specifier, context)
  },
})
const { lookupBarcodeProduct, parseOpenFoodFactsProduct } = await import("../lib/food-sources.ts")
hooks.deregister()

const barcode = "3017620422003"
const productWithImportedServing = {
  product_name: "Hazelnut spread",
  serving_size_imported: "15 g (15)",
  product_quantity: 400,
  product_quantity_unit: "g",
  nutriments: {
    "energy-kj_100g": 2252,
    proteins_100g: 6.3,
    fat_100g: 30.9,
    carbohydrates_100g: 57.5,
    fiber_100g: 0,
    sodium_100g: 0.043,
  },
}

test("uses imported serving labels and fills the per-serving column", () => {
  const product = parseOpenFoodFactsProduct(productWithImportedServing, barcode)
  assert.equal(product.servingSize, "15")
  assert.equal(product.servingUnit, "g")
  assert.equal(product.packSize, "400")
  assert.equal(product.servingsPack, "26.7")
  assert.equal(product.caloriesKj, 337.8)
  assert.equal(product.protein, 0.9)
  assert.equal(product.fat, 4.6)
  assert.equal(product.carbs, 8.6)
  assert.equal(product.dietaryFiber, 0)
  assert.equal(product.sodiumPer100, 43)
  assert.equal(product.sodium, 6.5)
  assert.equal(product.saturatedFat, null)
})

test("respects the reported per-serving values and scales missing per-100ml values", () => {
  const product = parseOpenFoodFactsProduct({
    product_name: "Chocolate milk",
    serving_size: "1 glass (250 ml)",
    quantity: "4 × 250 ml",
    nutrition_data_per: "serving",
    nutriments: { "energy-kcal_serving": 125, proteins: 10, fat_100g: 2, fat_serving: 4.9, sodium_serving: 0.25 },
  }, barcode)
  assert.equal(product.servingSize, "250")
  assert.equal(product.servingUnit, "ml")
  assert.equal(product.packSize, "1000")
  assert.equal(product.servingsPack, "4")
  assert.equal(product.caloriesKj, 523)
  assert.equal(product.caloriesKjPer100, 209.2)
  assert.equal(product.protein, 10)
  assert.equal(product.proteinPer100, 4)
  assert.equal(product.fat, 4.9)
  assert.equal(product.sodium, 250)
  assert.equal(product.sodiumPer100, 100)
})

test("does not mistake a count for a metric serving or a per-serving value for per 100", () => {
  const product = parseOpenFoodFactsProduct({
    product_name: "Biscuits",
    serving_size: "2 biscuits",
    quantity: "12 biscuits",
    nutrition_data_per: "serving",
    nutriments: { fat: 3, proteins_100g: 4 },
  }, barcode)
  assert.equal(product.servingSize, "")
  assert.equal(product.packSize, null)
  assert.equal(product.servingsPack, null)
  assert.equal(product.fat, 3)
  assert.equal(product.fatPer100, null)
  assert.equal(product.protein, null)
  assert.equal(product.proteinPer100, 4)
})

function mockProviders(t, openFoodFactsProduct) {
  t.mock.method(globalThis, "fetch", async (url) => {
    if (url.includes("openfoodfacts.org")) {
      return Response.json(openFoodFactsProduct ? { status: 1, product: openFoodFactsProduct } : { status: 0 })
    }
    if (url.includes("Search")) return Response.json({ Products: [{ Products: [{ Stockcode: 42 }] }] })
    if (url.includes("detail")) return Response.json({ Product: { Name: "Hazelnut spread", LargeImageFile: "https://example.com/food.jpg" } })
    return new Response()
  })
}

test("checks Open Food Facts when Woolworths only has product identity", async (t) => {
  mockProviders(t, productWithImportedServing)
  const product = await lookupBarcodeProduct(barcode)
  assert.equal(product.source, "openfoodfacts")
  assert.equal(product.servingSize, "15")
  assert.equal(product.protein, 0.9)
})

test("keeps the primary match when the fallback cannot supply more details", async (t) => {
  mockProviders(t, null)
  const product = await lookupBarcodeProduct(barcode)
  assert.equal(product.source, "woolworths")
  assert.equal(product.protein, null)
})
