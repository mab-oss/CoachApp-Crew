import type { MealSlot, MealTemplate, PlanIngredient } from "@/lib/types";
import { getFood } from "./foods";

function ing(foodId: string, grams: number): PlanIngredient {
  const food = getFood(foodId);
  if (!food) {
    throw new Error(`Unknown food id in template: ${foodId}`);
  }
  return { foodId, foodName: food.name, grams };
}

type RawTemplate = {
  id: string;
  name: string;
  slot: MealSlot;
  ingredients: PlanIngredient[];
  tags: string[];
};

const RAW: RawTemplate[] = [
  {
    id: "t_oat_pb",
    name: "Oatmeal with banana & peanut butter",
    slot: "breakfast",
    ingredients: [ing("oats", 60), ing("milk_whole", 200), ing("banana", 100), ing("peanut_butter", 15)],
    tags: ["budget", "high-protein"],
  },
  {
    id: "t_yogurt_parfait",
    name: "Greek yogurt parfait",
    slot: "breakfast",
    ingredients: [ing("greek_yogurt", 200), ing("oats", 30), ing("blueberries", 100), ing("honey", 10)],
    tags: ["high-protein", "quick"],
  },
  {
    id: "t_eggs_toast",
    name: "Scrambled eggs with spinach & toast",
    slot: "breakfast",
    ingredients: [ing("eggs", 120), ing("bread_whole_wheat", 70), ing("spinach", 50), ing("olive_oil", 5)],
    tags: ["high-protein"],
  },
  {
    id: "t_tofu_scramble",
    name: "Tofu scramble with toast",
    slot: "breakfast",
    ingredients: [ing("tofu", 150), ing("bread_whole_wheat", 70), ing("spinach", 50), ing("olive_oil", 5)],
    tags: ["plant-based", "high-protein"],
  },
  {
    id: "t_overnight_oats",
    name: "Overnight oats with chia & blueberries",
    slot: "breakfast",
    ingredients: [ing("oats", 60), ing("soy_milk", 200), ing("chia_seeds", 10), ing("blueberries", 80)],
    tags: ["plant-based", "make-ahead"],
  },
  {
    id: "t_oat_banana_almond",
    name: "Oatmeal with almond milk & almonds",
    slot: "breakfast",
    ingredients: [ing("oats", 60), ing("almond_milk", 200), ing("banana", 100), ing("almonds", 15)],
    tags: ["plant-based"],
  },
  {
    id: "t_cottage_toast",
    name: "Cottage cheese toast with tomato",
    slot: "breakfast",
    ingredients: [ing("cottage_cheese", 150), ing("bread_whole_wheat", 70), ing("tomato", 80), ing("olive_oil", 5)],
    tags: ["high-protein", "quick"],
  },
  {
    id: "t_egg_white_omelet",
    name: "Egg-white omelet with mushrooms",
    slot: "breakfast",
    ingredients: [
      ing("egg_whites", 200),
      ing("spinach", 50),
      ing("mushrooms", 50),
      ing("olive_oil", 5),
      ing("bread_whole_wheat", 70),
    ],
    tags: ["high-protein"],
  },
  {
    id: "t_chicken_rice",
    name: "Chicken & rice bowl",
    slot: "lunch",
    ingredients: [ing("chicken_breast", 120), ing("rice_white", 80), ing("broccoli", 100), ing("olive_oil", 8)],
    tags: ["high-protein", "meal-prep"],
  },
  {
    id: "t_lentil_soup",
    name: "Lentil soup with bread",
    slot: "lunch",
    ingredients: [ing("lentils", 80), ing("bread_whole_wheat", 70), ing("carrot", 60), ing("olive_oil", 8)],
    tags: ["budget", "plant-based"],
  },
  {
    id: "t_tuna_pasta",
    name: "Tuna pasta salad",
    slot: "lunch",
    ingredients: [ing("tuna_canned", 100), ing("pasta", 80), ing("tomato", 80), ing("olive_oil", 10)],
    tags: ["high-protein", "quick"],
  },
  {
    id: "t_chickpea_quinoa",
    name: "Chickpea & quinoa bowl",
    slot: "lunch",
    ingredients: [ing("chickpeas", 60), ing("quinoa", 50), ing("cucumber", 80), ing("olive_oil", 8)],
    tags: ["plant-based", "high-fiber"],
  },
  {
    id: "t_turkey_sandwich",
    name: "Turkey sandwich",
    slot: "lunch",
    ingredients: [
      ing("bread_whole_wheat", 100),
      ing("turkey_breast", 100),
      ing("lettuce", 30),
      ing("tomato", 50),
      ing("mustard", 10),
    ],
    tags: ["quick", "high-protein"],
  },
  {
    id: "t_tofu_stirfry",
    name: "Tofu vegetable stir-fry",
    slot: "lunch",
    ingredients: [
      ing("tofu", 150),
      ing("rice_white", 70),
      ing("mixed_vegetables", 150),
      ing("soy_sauce", 10),
      ing("olive_oil", 8),
    ],
    tags: ["plant-based", "high-protein"],
  },
  {
    id: "t_bean_burrito",
    name: "Black bean burrito bowl",
    slot: "lunch",
    ingredients: [ing("black_beans", 80), ing("rice_white", 60), ing("corn", 60), ing("salsa", 40), ing("avocado", 40)],
    tags: ["plant-based", "budget"],
  },
  {
    id: "t_salmon_rice",
    name: "Salmon & rice bowl",
    slot: "lunch",
    ingredients: [ing("salmon", 120), ing("rice_white", 70), ing("cucumber", 80), ing("olive_oil", 5)],
    tags: ["high-protein", "omega-3"],
  },
  {
    id: "t_chicken_pasta",
    name: "Chicken pasta with tomato sauce",
    slot: "lunch",
    ingredients: [ing("chicken_breast", 120), ing("pasta", 80), ing("tomato_sauce", 100), ing("olive_oil", 8)],
    tags: ["high-protein", "meal-prep"],
  },
  {
    id: "t_tempeh_bowl",
    name: "Tempeh & brown rice bowl",
    slot: "lunch",
    ingredients: [ing("tempeh", 120), ing("rice_brown", 70), ing("broccoli", 100), ing("soy_sauce", 10)],
    tags: ["plant-based", "high-protein"],
  },
  {
    id: "t_beef_potato",
    name: "Beef, potato & green beans",
    slot: "dinner",
    ingredients: [ing("ground_beef", 120), ing("potato", 250), ing("green_beans", 100), ing("olive_oil", 8)],
    tags: ["high-protein"],
  },
  {
    id: "t_lentil_curry",
    name: "Lentil curry with rice",
    slot: "dinner",
    ingredients: [ing("lentils", 80), ing("rice_white", 70), ing("tomato", 100), ing("coconut_milk", 40), ing("olive_oil", 5)],
    tags: ["plant-based", "budget"],
  },
  {
    id: "t_salmon_sweetpotato",
    name: "Salmon, sweet potato & broccoli",
    slot: "dinner",
    ingredients: [ing("salmon", 130), ing("sweet_potato", 250), ing("broccoli", 100), ing("olive_oil", 8)],
    tags: ["high-protein", "omega-3"],
  },
  {
    id: "t_tofu_peanut_noodles",
    name: "Tofu peanut noodles",
    slot: "dinner",
    ingredients: [
      ing("tofu", 120),
      ing("noodles_wheat", 80),
      ing("peanut_butter", 20),
      ing("mixed_vegetables", 100),
      ing("soy_sauce", 10),
    ],
    tags: ["plant-based", "high-protein"],
  },
  {
    id: "t_turkey_chili",
    name: "Turkey chili with rice",
    slot: "dinner",
    ingredients: [
      ing("ground_turkey", 120),
      ing("kidney_beans", 70),
      ing("tomato", 100),
      ing("rice_white", 50),
      ing("olive_oil", 5),
    ],
    tags: ["high-protein", "meal-prep"],
  },
  {
    id: "t_veggie_pasta",
    name: "Pasta with chickpeas & tomato",
    slot: "dinner",
    ingredients: [ing("pasta", 90), ing("chickpeas", 60), ing("tomato_sauce", 120), ing("olive_oil", 8)],
    tags: ["plant-based", "budget"],
  },
  {
    id: "t_egg_fried_rice",
    name: "Egg fried rice with peas",
    slot: "dinner",
    ingredients: [ing("eggs", 100), ing("rice_white", 80), ing("peas", 80), ing("soy_sauce", 10), ing("olive_oil", 8)],
    tags: ["budget", "quick"],
  },
  {
    id: "t_chicken_thigh_potato",
    name: "Chicken thigh, potato & kale",
    slot: "dinner",
    ingredients: [ing("chicken_thigh", 130), ing("potato", 250), ing("kale", 80), ing("olive_oil", 8)],
    tags: ["high-protein", "budget"],
  },
  {
    id: "t_seitan_stirfry",
    name: "Seitan stir-fry with rice",
    slot: "dinner",
    ingredients: [
      ing("seitan", 120),
      ing("rice_white", 70),
      ing("mixed_vegetables", 150),
      ing("soy_sauce", 10),
      ing("olive_oil", 8),
    ],
    tags: ["plant-based", "high-protein"],
  },
  {
    id: "t_cod_potato",
    name: "Baked cod, potato & green beans",
    slot: "dinner",
    ingredients: [ing("cod", 150), ing("potato", 250), ing("green_beans", 100), ing("olive_oil", 8)],
    tags: ["high-protein", "lean"],
  },
  {
    id: "t_apple_pb",
    name: "Apple with peanut butter",
    slot: "snack",
    ingredients: [ing("apple", 150), ing("peanut_butter", 20)],
    tags: ["quick"],
  },
  {
    id: "t_yogurt_berries",
    name: "Greek yogurt with berries",
    slot: "snack",
    ingredients: [ing("greek_yogurt", 150), ing("blueberries", 100)],
    tags: ["high-protein"],
  },
  {
    id: "t_trail_mix",
    name: "Trail mix",
    slot: "snack",
    ingredients: [ing("trail_mix", 40)],
    tags: ["no-cook"],
  },
  {
    id: "t_hummus_carrots",
    name: "Hummus with carrots",
    slot: "snack",
    ingredients: [ing("hummus", 80), ing("carrot", 100)],
    tags: ["plant-based"],
  },
  {
    id: "t_banana_shake",
    name: "Banana protein shake",
    slot: "snack",
    ingredients: [ing("banana", 100), ing("whey_protein", 30), ing("milk_skim", 200)],
    tags: ["high-protein"],
  },
  {
    id: "t_ricecake_avocado",
    name: "Rice cakes with avocado",
    slot: "snack",
    ingredients: [ing("rice_cakes", 30), ing("avocado", 60)],
    tags: ["plant-based", "quick"],
  },
  {
    id: "t_edamame_snack",
    name: "Salted edamame",
    slot: "snack",
    ingredients: [ing("edamame", 120)],
    tags: ["plant-based", "high-protein"],
  },
  {
    id: "t_orange_walnuts",
    name: "Orange with walnuts",
    slot: "snack",
    ingredients: [ing("orange", 150), ing("walnuts", 15)],
    tags: ["no-cook"],
  },
  {
    id: "t_peanut_banana_toast",
    name: "Peanut butter banana toast",
    slot: "snack",
    ingredients: [ing("bread_whole_wheat", 50), ing("peanut_butter", 20), ing("banana", 80)],
    tags: ["quick"],
  },
  {
    id: "t_cottage_berries",
    name: "Cottage cheese with strawberries",
    slot: "snack",
    ingredients: [ing("cottage_cheese", 150), ing("strawberries", 100)],
    tags: ["high-protein"],
  },
  {
    id: "t_popcorn_snack",
    name: "Popcorn with olive oil",
    slot: "snack",
    ingredients: [ing("popcorn", 30), ing("olive_oil", 5)],
    tags: ["plant-based", "budget"],
  },
];

function kcalOf(ingredients: PlanIngredient[]): number {
  return ingredients.reduce((sum, item) => {
    const food = getFood(item.foodId);
    return sum + (food ? (food.kcal * item.grams) / 100 : 0);
  }, 0);
}

function proteinOf(ingredients: PlanIngredient[]): number {
  return ingredients.reduce((sum, item) => {
    const food = getFood(item.foodId);
    return sum + (food ? (food.protein * item.grams) / 100 : 0);
  }, 0);
}

export const TEMPLATES: MealTemplate[] = RAW.map((template) => ({
  ...template,
  baseKcal: Math.round(kcalOf(template.ingredients)),
  baseProtein: Math.round(proteinOf(template.ingredients) * 10) / 10,
}));

export const TEMPLATE_BY_ID: Map<string, MealTemplate> = new Map(
  TEMPLATES.map((template) => [template.id, template]),
);
