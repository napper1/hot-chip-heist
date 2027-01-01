import { AngelPlace } from "./angel-place.js";
import { ChineseGarden, GARDEN_CLEARINGS } from "./chinese-garden.js";
import { ElizabethBay, RESERVE_CLEARINGS } from "./elizabeth-bay.js";
import { FoundationPark, RUINS_CLEARINGS } from "./foundation-park.js";
import { LavenderBay, LAVENDER_CLEARINGS } from "./lavender-bay.js";

// Each launch is x, z and a heading. Search areas sit off centre, so the circle
// doesn't give the spot away. Photo points are x, height above the ground, z.
export const SECRETS = [
  {
    id: "angel-place",
    Place: AngelPlace,
    teaser: "The empty cages",
    title: "Forgotten Songs",
    place: "Angel Place, Sydney CBD",
    clue: "Over a hundred cages hang above a city laneway, and there isn't a bird in any of them. But one cage isn't empty.",
    hints: [
      "The laneway runs beside a concert hall, just north of Martin Place.",
      "Look between George Street and Pitt Street. Somebody has dropped chips at both ends.",
    ],
    story: "More than a hundred empty birdcages hang over this laneway. They remember fifty kinds of birds once heard in central Sydney. The artwork by Michael Thomas Hill and his collaborators first went up for a few months in 2009, then came back for good in 2012.",
    visit: "Walk in from George Street or Pitt Street, just north of Martin Place. Speakers play the birds' calls, and the night birds take over after dark.",
    launch: [-176, 133, Math.PI],
    searchArea: { x: -430, z: 760, radius: 150 },
    photo: { from: [-494, 6.5, 795.2], to: [-474, 12, 797.3] },
  },
  {
    id: "foundation-park",
    Place: FoundationPark,
    teaser: "Dinner for nobody",
    title: "The houses on the cliff",
    place: "Foundation Park, The Rocks",
    clue: "Eight tiny houses once clung to a cliff. The roofs are gone and so are the families, but dinner is still on the table.",
    hints: [
      "The cliff is in The Rocks, tucked behind the shops.",
      "Look between the Harbour Bridge approach and Circular Quay for broken sandstone walls with steel furniture inside.",
    ],
    story: "Between 1874 and 1878, eight little houses were built into this sandstone cliff. Only their foundations are left. Sculptor Peter Cole's steel furniture stands in the ruins to show how tightly families had to squeeze in.",
    visit: "It's on Gloucester Walk, behind the shops in Playfair Street. It's free and easy to walk straight past.",
    launch: [300, 320, -Math.PI / 2],
    searchArea: { x: -420, z: -230, radius: 140 },
    photo: { from: [-446, 11, -178], to: [-463, 3.5, -192] },
  },
  {
    id: "lavender-bay",
    Place: LavenderBay,
    teaser: "The biggest umbrella",
    title: "Wendy's Secret Garden",
    place: "Lavender Bay, North Sydney",
    clue: "She never asked permission. She just turned an old railway dump into a garden. There's a bench there, under the biggest umbrella on the harbour.",
    hints: [
      "Cross the harbour. The garden slopes down to a quiet bay near Luna Park.",
      "It's at the top of Lavender Bay. The umbrella has roots, so fly in low, under the leaves.",
    ],
    story: "After the painter Brett Whiteley died in 1992, Wendy Whiteley began clearing the derelict railway land below their Lavender Bay home. It grew into a garden of winding paths, tall figs and sculptures, and it's now open to everyone.",
    visit: "Walk down through Clark Park from Lavender Street. It's free. Take a picnic.",
    launch: [150, -1050, 0],
    searchArea: { x: -350, z: -1740, radius: 170 },
    photo: { from: [-421, 6, -1752], to: [-396, 7, -1778] },
  },
  {
    id: "elizabeth-bay",
    Place: ElizabethBay,
    teaser: "Troll's lunch",
    title: "The garden nobody bought",
    place: "Arthur McElhone Reserve, Elizabeth Bay",
    clue: "In front of a grand old house is a pond full of fat orange fish. They aren't allowed chips, so somebody hid some under the bridge.",
    hints: [
      "Head east, past the navy ships at Woolloomooloo and over the hill.",
      "The house is Elizabeth Bay House. The stone bridge is in the little park on its harbour side, and you can fly through the arch.",
    ],
    story: "When the grounds of Elizabeth Bay House were carved up in 1927, the blocks in front never sold. The council bought them in 1948, and Ilmars Berzins, reputedly Australia's first formally trained landscape architect, designed this garden with its pond and stone bridge.",
    visit: "It's on the corner of Billyard and Onslow avenues. It's free, with a view down the harbour to the Heads.",
    launch: [420, 760, Math.PI * 0.75],
    searchArea: { x: 1230, z: 1130, radius: 150 },
    photo: { from: [1279, 7.5, 1111], to: [1271, 3.5, 1088] },
  },
  {
    id: "chinese-garden",
    Place: ChineseGarden,
    teaser: "Behind the falling water",
    title: "Chinese Garden of Friendship",
    place: "Darling Harbour",
    clue: "A blue dragon and a brown dragon share a wall beside a lake. Ask them what's cooking behind the falling water.",
    hints: [
      "Follow Darling Harbour south until the water runs out.",
      "Look for a garden inside a white wall. Cross the lake and fly straight through the waterfall.",
    ],
    story: "This garden opened in 1988 to celebrate the friendship between Sydney and its sister city, Guangzhou. The Dragon Wall was a gift from Guangdong province. The brown dragon stands for Guangdong and the blue one for New South Wales.",
    visit: "It's at the southern end of Darling Harbour, next to Tumbalong Park. There's an entry fee. Watch for the wild water dragons that live there.",
    launch: [-120, 1250, Math.PI],
    searchArea: { x: -990, z: 1800, radius: 150 },
    photo: { from: [-938, 8, 1860], to: [-960, 2, 1825] },
  },
];

const CLEARINGS = [...GARDEN_CLEARINGS, ...RESERVE_CLEARINGS, ...RUINS_CLEARINGS, ...LAVENDER_CLEARINGS];

// Mapped trees would otherwise grow through the secret places.
export function withoutBlockingTrees(city) {
  const isBlocking = ([x, z]) => CLEARINGS.some(([cx, cz, radius]) => Math.hypot(x - cx, z - cz) < radius);
  return { ...city, trees: city.trees.filter((spot) => !isBlocking(spot)) };
}
