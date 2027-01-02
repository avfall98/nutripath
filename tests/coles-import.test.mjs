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
const {
  cleanColesProductUrl,
  extractColesPageProduct,
  isColesUrl,
  isWoolworthsUrl,
  parseColesProduct,
} = await import("../lib/food-sources.ts")
hooks.deregister()

// Shape of props.pageProps.product captured from a live Coles product page.
const milkProduct = {
  name: "Full Cream Milk",
  brand: "Coles",
  size: "2L",
  imageUris: [{ altText: "", type: "default", uri: "/4/439693.jpg" }],
  nutrition: {
    title: "Nutritional information",
    servingsPerPackage: "8.00",
    servingSize: "250mL",
    breakdown: [
      {
        title: "Per Serving",
        nutrients: [
          { nutrient: "Energy (kJ)", value: "650 kJ" },
          { nutrient: "Energy (Cal)", value: "155 Cal" },
          { nutrient: "Protein", value: "8.75 g" },
          { nutrient: "Fat - Total", value: "8.25 g" },
          { nutrient: "Fat - Saturated", value: "5.75 g" },
          { nutrient: "Carbohydrate", value: "11.5 g" },
          { nutrient: "Sugars - Total", value: "11 g" },
          { nutrient: "Dietary Fibre", value: "0.025 g" },
          { nutrient: "Sodium", value: "90 mg" },
          { nutrient: "Calcium", value: "308 mg" },
        ],
      },
      {
        title: "Per 100g/ml",
        nutrients: [
          { nutrient: "Energy (kJ)", value: "260 kJ" },
          { nutrient: "Protein", value: "3.5 g" },
          { nutrient: "Fat - Total", value: "3.3 g" },
          { nutrient: "Fat - Saturated", value: "2.3 g" },
          { nutrient: "Carbohydrate", value: "4.6 g" },
          { nutrient: "Sugars - Total", value: "4.4 g" },
          { nutrient: "Dietary Fibre", value: "0.01 g" },
          { nutrient: "Sodium", value: "36 mg" },
        ],
      },
    ],
  },
  additionalInfo: [{ title: "Ingredients", description: "Homogenised and Pasteurised Full Cream Milk" }],
}

const bananasProduct = {
  name: "Bananas Mini Pack",
  brand: "Coles",
  size: "750g",
  imageUris: [{ altText: "", type: "default", uri: "/2/2511791.jpg" }],
  nutrition: null,
  additionalInfo: [{ title: "Storage instructions", description: "Store at room temperature" }],
}

test("cleans Coles links and recognises supported hosts", () => {
  assert.equal(
    cleanColesProductUrl(
      "https://www.coles.com.au/product/coles-full-cream-milk-2l-439693?utm_source=app&pid=abc#reviews",
    ),
    "https://www.coles.com.au/product/coles-full-cream-milk-2l-439693",
  )
  assert.equal(
    cleanColesProductUrl("coles.com.au/product/bananas-mini-pack-750g-2511791/"),
    "https://www.coles.com.au/product/bananas-mini-pack-750g-2511791",
  )
  assert.equal(cleanColesProductUrl("https://www.coles.com.au/browse/dairy-eggs-fridge"), null)
  assert.equal(cleanColesProductUrl("https://www.woolworths.com.au/shop/productdetails/439693"), null)
  assert.equal(cleanColesProductUrl("439693"), null)

  assert.equal(isColesUrl("https://www.coles.com.au/product/coles-full-cream-milk-2l-439693?x=1"), true)
  assert.equal(isColesUrl("https://www.woolworths.com.au/shop/productdetails/439693"), false)
  assert.equal(isWoolworthsUrl("https://www.woolworths.com.au/shop/productdetails/439693"), true)
  assert.equal(isWoolworthsUrl("not a link"), false)
})

test("extracts the product JSON from __NEXT_DATA__", () => {
  const html = `<html><body><script id="__NEXT_DATA__" type="application/json">${JSON.stringify({
    props: { pageProps: { product: milkProduct } },
  })}</script></body></html>`
  const product = extractColesPageProduct(html)
  assert.equal(product.name, "Full Cream Milk")
  assert.equal(extractColesPageProduct("<html><body>challenge</body></html>"), null)
  assert.equal(extractColesPageProduct('<script id="__NEXT_DATA__">{oops</script>'), null)
})

test("maps the Coles nutrition panel into both columns", () => {
  const product = parseColesProduct(milkProduct, "https://www.coles.com.au/product/coles-full-cream-milk-2l-439693")
  assert.equal(product.source, "coles")
  assert.equal(product.name, "Full Cream Milk")
  assert.equal(product.brand, "Coles")
  assert.equal(product.imageUrl, "https://cdn.productimages.coles.com.au/productimages/4/439693.jpg")
  assert.equal(product.infoUrl, "https://www.coles.com.au/product/coles-full-cream-milk-2l-439693")
  assert.equal(product.servingSize, "250")
  assert.equal(product.servingUnit, "ml")
  assert.equal(product.servingsPack, "8")
  assert.equal(product.packSize, "2000")

  assert.equal(product.caloriesKj, 650)
  assert.equal(product.protein, 8.75)
  assert.equal(product.fat, 8.25)
  assert.equal(product.saturatedFat, 5.75)
  assert.equal(product.carbs, 11.5)
  assert.equal(product.sugars, 11)
  assert.equal(product.dietaryFiber, 0.025)
  assert.equal(product.sodium, 90)

  assert.equal(product.caloriesKjPer100, 260)
  assert.equal(product.proteinPer100, 3.5)
  assert.equal(product.fatPer100, 3.3)
  assert.equal(product.saturatedFatPer100, 2.3)
  assert.equal(product.carbsPer100, 4.6)
  assert.equal(product.sugarsPer100, 4.4)
  assert.equal(product.dietaryFiberPer100, 0.01)
  assert.equal(product.sodiumPer100, 36)
  assert.equal(product.nutritionPanelMissing, undefined)
})

test("keeps product identity when a Coles item has no nutrition panel", () => {
  const product = parseColesProduct(
    bananasProduct,
    "https://www.coles.com.au/product/coles-bananas-mini-pack-750g-2511791",
  )
  assert.equal(product.name, "Bananas Mini Pack")
  assert.equal(product.brand, "Coles")
  assert.equal(product.imageUrl, "https://cdn.productimages.coles.com.au/productimages/2/2511791.jpg")
  assert.equal(product.infoUrl, "https://www.coles.com.au/product/coles-bananas-mini-pack-750g-2511791")
  assert.equal(product.packSize, "750")
  assert.equal(product.servingUnit, "g")
  assert.equal(product.servingSize, "")
  assert.equal(product.nutritionPanelMissing, true)
  assert.equal(product.caloriesKj, null)
  assert.equal(product.protein, null)
  assert.equal(product.sodiumPer100, null)
})

test("scales the missing column and reads alternative NIP shapes", () => {
  const product = parseColesProduct(
    {
      name: "Oat bar",
      brand: "Coles",
      size: "200g",
      imageUris: [{ uri: "https://cdn.productimages.coles.com.au/productimages/1/123.jpg" }],
      nutrition: { servingSize: "40g", servingsPerPackage: "5", breakdown: [] },
      additionalInfo: {
        nutritionalInformation: [
          {
            title: "Per Serving",
            nutrients: [
              { nutrient: "Energy (kJ)", value: "720 kJ" },
              { nutrient: "Protein", value: "4.4 g" },
            ],
          },
        ],
      },
    },
    "https://www.coles.com.au/product/oat-bar-200g-123",
  )
  assert.equal(product.servingUnit, "g")
  assert.equal(product.servingSize, "40")
  assert.equal(product.packSize, "200")
  assert.equal(product.servingsPack, "5")
  assert.equal(product.caloriesKj, 720)
  assert.equal(product.caloriesKjPer100, 1800)
  assert.equal(product.protein, 4.4)
  assert.equal(product.proteinPer100, 11)
  assert.equal(product.nutritionPanelMissing, undefined)
})
