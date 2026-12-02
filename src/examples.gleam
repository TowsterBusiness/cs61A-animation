//// The drawings that a browser with no saved library starts with: each one's
//// name and source.

pub const all = [
  #(
    "balls",
    "// Balls and boxes of mixed sizes. The slider adds more of both.
fn draw(shape_slider: Int) -> List(Path) {
  let ball_count = 14 + shape_slider / 5
  let box_count = 5 + shape_slider / 20
  items(0, ball_count + box_count, ball_count, -460, -460, 36)
}

fn items(i: Int, n: Int, balls: Int, x: Int, y: Int, row: Int) -> List(Path) {
  case i == n {
    True -> []
    False ->
      case i < balls {
        True -> lay_ball(i, n, balls, x, y, row, 8 + pick(i, 3, 36))
        False ->
          lay_box(
            i,
            n,
            balls,
            x,
            y,
            row,
            12 + pick(i, 6, 40),
            12 + pick(i, 7, 36),
          )
      }
  }
}

fn lay_ball(
  i: Int,
  n: Int,
  balls: Int,
  x: Int,
  y: Int,
  row: Int,
  r: Int,
) -> List(Path) {
  let wide = r * 2 + 28
  let tall = r * 2 + 28
  case x + wide > 450 {
    True -> items(i, n, balls, -460, y + row, tall)
    False -> {
      let next_row = case tall > row {
        True -> tall
        False -> row
      }
      list.append(
        circle(x + r, y + r, r, 4 + r / 8, 0, 16),
        items(i + 1, n, balls, x + wide, y, next_row),
      )
    }
  }
}

fn lay_box(
  i: Int,
  n: Int,
  balls: Int,
  x: Int,
  y: Int,
  row: Int,
  hw: Int,
  hh: Int,
) -> List(Path) {
  let wide = hw * 2 + 28
  let tall = hh * 2 + 28
  case x + wide > 450 {
    True -> items(i, n, balls, -460, y + row, tall)
    False -> {
      let next_row = case tall > row {
        True -> tall
        False -> row
      }
      list.append(
        box(x + hw, y + hh, hw, hh, 4 + { hw + hh } / 12),
        items(i + 1, n, balls, x + wide, y, next_row),
      )
    }
  }
}

fn box(cx: Int, cy: Int, hw: Int, hh: Int, thick: Int) -> List(Path) {
  let left = cx - hw
  let right = cx + hw
  let top = cy - hh
  let bottom = cy + hh
  [
    Path(Line(Point(left, top), Point(right, top)), 0, 0, thick),
    Path(Line(Point(right, top), Point(right, bottom)), 0, 0, thick),
    Path(Line(Point(right, bottom), Point(left, bottom)), 0, 0, thick),
    Path(Line(Point(left, bottom), Point(left, top)), 0, 0, thick),
  ]
}

fn pick(i: Int, salt: Int, span: Int) -> Int {
  let n = { i * 374761393 + salt * 668265263 + 1442695041 } % 1000003
  let m = case n < 0 {
    True -> 0 - n
    False -> n
  }
  m % span
}

fn circle(cx: Int, cy: Int, r: Int, thick: Int, i: Int, n: Int) -> List(Path) {
  case i == n {
    True -> []
    False -> {
      let a0 = i * 360 / n
      let a1 = { i + 1 } * 360 / n
      [
        Path(
          Line(
            Point(cx + cos(a0) * r / 1000, cy + sin(a0) * r / 1000),
            Point(cx + cos(a1) * r / 1000, cy + sin(a1) * r / 1000),
          ),
          0,
          0,
          thick,
        ),
        ..circle(cx, cy, r, thick, i + 1, n)
      ]
    }
  }
}
",
  ),
  #(
    "arms",
    "// mx and my are the mouse, in the same coordinates as Point.
// Two arms reach it with inverse kinematics. The slider sets their length.
fn draw(shape_slider: Int) -> List(Path) {
  let upper = 110 + shape_slider
  let fore = 100 + shape_slider
  let left = Point(-170, 40)
  let right = Point(170, 40)
  [
    Path(Line(left, right), 0, 0, 8),
    Path(Line(Point(0, 40), Point(0, 280)), 0, 0, 8),
    Path(Line(Point(mx - 14, my), Point(mx + 14, my)), 0, 0, 2),
    Path(Line(Point(mx, my - 14), Point(mx, my + 14)), 0, 0, 2),
    ..list.append(
      arm(left, upper, fore, -1),
      arm(right, upper, fore, 1),
    )
  ]
}

fn arm(shoulder: Point, upper: Int, fore: Int, bend: Int) -> List(Path) {
  let dx0 = mx - shoulder.x
  let dy0 = my - shoulder.y
  let dist0 = sqrt(dx0 * dx0 + dy0 * dy0)
  let dx = case dist0 == 0 {
    True -> 0
    False -> dx0
  }
  let dy = case dist0 == 0 {
    True -> 1
    False -> dy0
  }
  let dist = case dist0 == 0 {
    True -> 1
    False -> dist0
  }
  let reach = clamp(dist, abs(upper - fore), upper + fore)
  let hand =
    Point(shoulder.x + dx * reach / dist, shoulder.y + dy * reach / dist)
  case reach == 0 {
    True -> [Path(Line(shoulder, hand), 0, 0, 10)]
    False -> {
      let num = upper * upper + reach * reach - fore * fore
      let offset = acos(1000 * num / { 2 * upper * reach })
      let angle = atan2(dy, dx) + bend * offset
      let elbow =
        Point(
          shoulder.x + upper * cos(angle) / 1000,
          shoulder.y + upper * sin(angle) / 1000,
        )
      [
        Path(Line(shoulder, elbow), 0, 0, 11),
        Path(Line(elbow, hand), 0, 0, 8),
      ]
    }
  }
}

fn clamp(n: Int, lo: Int, hi: Int) -> Int {
  case n < lo {
    True -> lo
    False ->
      case n > hi {
        True -> hi
        False -> n
      }
  }
}
",
  ),
  #(
    "growing_tree",
    "// follow is the place slider: 0 keeps the tree in the center, and 1
// plants it on the mouse. reset-on-move starts that tree over on a move.
// The shape slider sets how many times it branches.
fn draw(shape_slider: Int) -> List(Path) {
  let depth = 4 + shape_slider / 25
  case follow > 0 {
    True -> grow(mx, my, 0, depth)
    False -> grow(0, 0, 0, depth)
  }
}

fn grow(x: Int, y: Int, angle: Int, depth: Int) -> List(Path) {
  case angle >= 360 {
    True -> []
    False ->
      list.append(
        branch(
          Point(x, y),
          Point(cos(angle) * 80 / 1000, sin(angle) * 80 / 1000),
          0,
          depth,
        ),
        grow(x, y, angle + 45, depth),
      )
  }
}

fn branch(p: Point, d: Point, level: Int, depth: Int) -> List(Path) {
  case level == depth {
    True -> []
    False -> {
      let q = Point(p.x + d.x, p.y + d.y)
      let next = sqrt(d.x * d.x + d.y * d.y) * 4 / 5
      let turn = atan2(d.y, d.x)
      let left =
        Point(cos(turn - 45) * next / 1000, sin(turn - 45) * next / 1000)
      let right =
        Point(cos(turn + 45) * next / 1000, sin(turn + 45) * next / 1000)
      let t = level * 4
      [
        Path(Line(p, q), t, t + 4, depth - level + 1),
        ..list.append(
          branch(q, left, level + 1, depth),
          branch(q, right, level + 1, depth),
        )
      ]
    }
  }
}
",
  ),
  #(
    "fan",
    "fn draw(shape_slider: Int) -> List(Path) {
  fan(30, Point(-200, -200))
}

fn fan(n: Int, start: Point) -> List(Path) {
  case n > 0 {
    True -> [Path(Line(start, Point(n * 10, 200)), 0, 30, 3), ..fan(n - 1, start)]
    False -> []
  }
}
",
  ),
  #(
    "square_spiral",
    "fn draw(shape_slider: Int) -> List(Path) {
  let turns = 20 + shape_slider / 4
  spiral(Point(0, 0), Point(1, 0), 0, turns)
}

fn spiral(p: Point, d: Point, i: Int, n: Int) -> List(Path) {
  case i == n {
    True -> []
    False -> {
      let len = { i / 2 + 1 } * 24
      let q = Point(p.x + d.x * len, p.y + d.y * len)
      [
        Path(Line(p, q), i * 3, i * 3 + 3, 3),
        ..spiral(q, Point(0 - d.y, d.x), i + 1, n)
      ]
    }
  }
}
",
  ),
  #(
    "string_art",
    "fn draw(shape_slider: Int) -> List(Path) {
  let n = 8 + shape_slider / 10
  list.flatten([
    quadrant(1, 1, n, 0),
    quadrant(-1, 1, n, n + 1),
    quadrant(-1, -1, n, { n + 1 } * 2),
    quadrant(1, -1, n, { n + 1 } * 3),
  ])
}

fn quadrant(sx: Int, sy: Int, n: Int, base: Int) -> List(Path) {
  strings(0, sx, sy, n, base)
}

fn strings(i: Int, sx: Int, sy: Int, n: Int, base: Int) -> List(Path) {
  case i > n {
    True -> []
    False -> {
      let a = Point(sx * 420 * i / n, 0)
      let b = Point(0, sy * 420 * { n - i } / n)
      let t = { base + i } * 2
      [Path(Line(a, b), t, t + 8, 2), ..strings(i + 1, sx, sy, n, base)]
    }
  }
}
",
  ),
  #(
    "tree",
    "fn draw(shape_slider: Int) -> List(Path) {
  let depth = 4 + shape_slider / 20
  branch(Point(0, 420), Point(0, -220), 0, depth)
}

fn branch(p: Point, d: Point, level: Int, depth: Int) -> List(Path) {
  case level == depth {
    True -> []
    False -> {
      let q = Point(p.x + d.x, p.y + d.y)
      let left = Point({ d.x - d.y } / 2, { d.y + d.x } / 2)
      let right = Point({ d.x + d.y } / 2, { d.y - d.x } / 2)
      [
        Path(Line(p, q), level * 4, level * 4 + 4, depth - level),
        ..list.append(
          branch(q, left, level + 1, depth),
          branch(q, right, level + 1, depth),
        )
      ]
    }
  }
}
",
  ),
]
