//# sourceMappingURL=examples.mjs.map
import { List$Empty$const as $List$Empty$const, prepend as listPrepend } from "./gleam.mjs";

export const all = /* @__PURE__ */ listPrepend(
  [
    "balls",
    "// Balls and boxes of mixed sizes. The slider adds more of both.\nfn draw(shape_slider: Int) -> List(Path) {\n  let ball_count = 14 + shape_slider / 5\n  let box_count = 5 + shape_slider / 20\n  items(0, ball_count + box_count, ball_count, -460, -460, 36)\n}\n\nfn items(i: Int, n: Int, balls: Int, x: Int, y: Int, row: Int) -> List(Path) {\n  case i == n {\n    True -> []\n    False ->\n      case i < balls {\n        True -> lay_ball(i, n, balls, x, y, row, 8 + pick(i, 3, 36))\n        False ->\n          lay_box(\n            i,\n            n,\n            balls,\n            x,\n            y,\n            row,\n            12 + pick(i, 6, 40),\n            12 + pick(i, 7, 36),\n          )\n      }\n  }\n}\n\nfn lay_ball(\n  i: Int,\n  n: Int,\n  balls: Int,\n  x: Int,\n  y: Int,\n  row: Int,\n  r: Int,\n) -> List(Path) {\n  let wide = r * 2 + 28\n  let tall = r * 2 + 28\n  case x + wide > 450 {\n    True -> items(i, n, balls, -460, y + row, tall)\n    False -> {\n      let next_row = case tall > row {\n        True -> tall\n        False -> row\n      }\n      list.append(\n        circle(x + r, y + r, r, 4 + r / 8, 0, 16),\n        items(i + 1, n, balls, x + wide, y, next_row),\n      )\n    }\n  }\n}\n\nfn lay_box(\n  i: Int,\n  n: Int,\n  balls: Int,\n  x: Int,\n  y: Int,\n  row: Int,\n  hw: Int,\n  hh: Int,\n) -> List(Path) {\n  let wide = hw * 2 + 28\n  let tall = hh * 2 + 28\n  case x + wide > 450 {\n    True -> items(i, n, balls, -460, y + row, tall)\n    False -> {\n      let next_row = case tall > row {\n        True -> tall\n        False -> row\n      }\n      list.append(\n        box(x + hw, y + hh, hw, hh, 4 + { hw + hh } / 12),\n        items(i + 1, n, balls, x + wide, y, next_row),\n      )\n    }\n  }\n}\n\nfn box(cx: Int, cy: Int, hw: Int, hh: Int, thick: Int) -> List(Path) {\n  let left = cx - hw\n  let right = cx + hw\n  let top = cy - hh\n  let bottom = cy + hh\n  [\n    Path(Line(Point(left, top), Point(right, top)), 0, 0, thick),\n    Path(Line(Point(right, top), Point(right, bottom)), 0, 0, thick),\n    Path(Line(Point(right, bottom), Point(left, bottom)), 0, 0, thick),\n    Path(Line(Point(left, bottom), Point(left, top)), 0, 0, thick),\n  ]\n}\n\nfn pick(i: Int, salt: Int, span: Int) -> Int {\n  let n = { i * 374761393 + salt * 668265263 + 1442695041 } % 1000003\n  let m = case n < 0 {\n    True -> 0 - n\n    False -> n\n  }\n  m % span\n}\n\nfn circle(cx: Int, cy: Int, r: Int, thick: Int, i: Int, n: Int) -> List(Path) {\n  case i == n {\n    True -> []\n    False -> {\n      let a0 = i * 360 / n\n      let a1 = { i + 1 } * 360 / n\n      [\n        Path(\n          Line(\n            Point(cx + cos(a0) * r / 1000, cy + sin(a0) * r / 1000),\n            Point(cx + cos(a1) * r / 1000, cy + sin(a1) * r / 1000),\n          ),\n          0,\n          0,\n          thick,\n        ),\n        ..circle(cx, cy, r, thick, i + 1, n)\n      ]\n    }\n  }\n}\n",
  ],
  listPrepend(
    [
      "arms",
      "// mx and my are the mouse, in the same coordinates as Point.\n// Two arms reach it with inverse kinematics. The slider sets their length.\nfn draw(shape_slider: Int) -> List(Path) {\n  let upper = 110 + shape_slider\n  let fore = 100 + shape_slider\n  let left = Point(-170, 40)\n  let right = Point(170, 40)\n  [\n    Path(Line(left, right), 0, 0, 8),\n    Path(Line(Point(0, 40), Point(0, 280)), 0, 0, 8),\n    Path(Line(Point(mx - 14, my), Point(mx + 14, my)), 0, 0, 2),\n    Path(Line(Point(mx, my - 14), Point(mx, my + 14)), 0, 0, 2),\n    ..list.append(\n      arm(left, upper, fore, -1),\n      arm(right, upper, fore, 1),\n    )\n  ]\n}\n\nfn arm(shoulder: Point, upper: Int, fore: Int, bend: Int) -> List(Path) {\n  let dx0 = mx - shoulder.x\n  let dy0 = my - shoulder.y\n  let dist0 = sqrt(dx0 * dx0 + dy0 * dy0)\n  let dx = case dist0 == 0 {\n    True -> 0\n    False -> dx0\n  }\n  let dy = case dist0 == 0 {\n    True -> 1\n    False -> dy0\n  }\n  let dist = case dist0 == 0 {\n    True -> 1\n    False -> dist0\n  }\n  let reach = clamp(dist, abs(upper - fore), upper + fore)\n  let hand =\n    Point(shoulder.x + dx * reach / dist, shoulder.y + dy * reach / dist)\n  case reach == 0 {\n    True -> [Path(Line(shoulder, hand), 0, 0, 10)]\n    False -> {\n      let num = upper * upper + reach * reach - fore * fore\n      let offset = acos(1000 * num / { 2 * upper * reach })\n      let angle = atan2(dy, dx) + bend * offset\n      let elbow =\n        Point(\n          shoulder.x + upper * cos(angle) / 1000,\n          shoulder.y + upper * sin(angle) / 1000,\n        )\n      [\n        Path(Line(shoulder, elbow), 0, 0, 11),\n        Path(Line(elbow, hand), 0, 0, 8),\n      ]\n    }\n  }\n}\n\nfn clamp(n: Int, lo: Int, hi: Int) -> Int {\n  case n < lo {\n    True -> lo\n    False ->\n      case n > hi {\n        True -> hi\n        False -> n\n      }\n  }\n}\n",
    ],
    listPrepend(
      [
        "growing_tree",
        "// follow is the place slider: 0 keeps the tree in the center, and 1\n// plants it on the mouse. reset-on-move starts that tree over on a move.\n// The shape slider sets how many times it branches.\nfn draw(shape_slider: Int) -> List(Path) {\n  let depth = 4 + shape_slider / 25\n  case follow > 0 {\n    True -> grow(mx, my, 0, depth)\n    False -> grow(0, 0, 0, depth)\n  }\n}\n\nfn grow(x: Int, y: Int, angle: Int, depth: Int) -> List(Path) {\n  case angle >= 360 {\n    True -> []\n    False ->\n      list.append(\n        branch(\n          Point(x, y),\n          Point(cos(angle) * 80 / 1000, sin(angle) * 80 / 1000),\n          0,\n          depth,\n        ),\n        grow(x, y, angle + 45, depth),\n      )\n  }\n}\n\nfn branch(p: Point, d: Point, level: Int, depth: Int) -> List(Path) {\n  case level == depth {\n    True -> []\n    False -> {\n      let q = Point(p.x + d.x, p.y + d.y)\n      let next = sqrt(d.x * d.x + d.y * d.y) * 4 / 5\n      let turn = atan2(d.y, d.x)\n      let left =\n        Point(cos(turn - 45) * next / 1000, sin(turn - 45) * next / 1000)\n      let right =\n        Point(cos(turn + 45) * next / 1000, sin(turn + 45) * next / 1000)\n      let t = level * 4\n      [\n        Path(Line(p, q), t, t + 4, depth - level + 1),\n        ..list.append(\n          branch(q, left, level + 1, depth),\n          branch(q, right, level + 1, depth),\n        )\n      ]\n    }\n  }\n}\n",
      ],
      listPrepend(
        [
          "fan",
          "fn draw(shape_slider: Int) -> List(Path) {\n  fan(30, Point(-200, -200))\n}\n\nfn fan(n: Int, start: Point) -> List(Path) {\n  case n > 0 {\n    True -> [Path(Line(start, Point(n * 10, 200)), 0, 30, 3), ..fan(n - 1, start)]\n    False -> []\n  }\n}\n",
        ],
        listPrepend(
          [
            "square_spiral",
            "fn draw(shape_slider: Int) -> List(Path) {\n  let turns = 20 + shape_slider / 4\n  spiral(Point(0, 0), Point(1, 0), 0, turns)\n}\n\nfn spiral(p: Point, d: Point, i: Int, n: Int) -> List(Path) {\n  case i == n {\n    True -> []\n    False -> {\n      let len = { i / 2 + 1 } * 24\n      let q = Point(p.x + d.x * len, p.y + d.y * len)\n      [\n        Path(Line(p, q), i * 3, i * 3 + 3, 3),\n        ..spiral(q, Point(0 - d.y, d.x), i + 1, n)\n      ]\n    }\n  }\n}\n",
          ],
          listPrepend(
            [
              "string_art",
              "fn draw(shape_slider: Int) -> List(Path) {\n  let n = 8 + shape_slider / 10\n  list.flatten([\n    quadrant(1, 1, n, 0),\n    quadrant(-1, 1, n, n + 1),\n    quadrant(-1, -1, n, { n + 1 } * 2),\n    quadrant(1, -1, n, { n + 1 } * 3),\n  ])\n}\n\nfn quadrant(sx: Int, sy: Int, n: Int, base: Int) -> List(Path) {\n  strings(0, sx, sy, n, base)\n}\n\nfn strings(i: Int, sx: Int, sy: Int, n: Int, base: Int) -> List(Path) {\n  case i > n {\n    True -> []\n    False -> {\n      let a = Point(sx * 420 * i / n, 0)\n      let b = Point(0, sy * 420 * { n - i } / n)\n      let t = { base + i } * 2\n      [Path(Line(a, b), t, t + 8, 2), ..strings(i + 1, sx, sy, n, base)]\n    }\n  }\n}\n",
            ],
            listPrepend(
              [
                "tree",
                "fn draw(shape_slider: Int) -> List(Path) {\n  let depth = 4 + shape_slider / 20\n  branch(Point(0, 420), Point(0, -220), 0, depth)\n}\n\nfn branch(p: Point, d: Point, level: Int, depth: Int) -> List(Path) {\n  case level == depth {\n    True -> []\n    False -> {\n      let q = Point(p.x + d.x, p.y + d.y)\n      let left = Point({ d.x - d.y } / 2, { d.y + d.x } / 2)\n      let right = Point({ d.x + d.y } / 2, { d.y - d.x } / 2)\n      [\n        Path(Line(p, q), level * 4, level * 4 + 4, depth - level),\n        ..list.append(\n          branch(q, left, level + 1, depth),\n          branch(q, right, level + 1, depth),\n        )\n      ]\n    }\n  }\n}\n",
              ],
              $List$Empty$const,
            ),
          ),
        ),
      ),
    ),
  ),
);
