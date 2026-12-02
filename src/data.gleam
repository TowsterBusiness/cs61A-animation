//// The library of saved drawings. A drawing is a name and the source of its draw
//// function.

import gleam/list
import gleam/string

// ── localStorage (data_ffi.mjs) ───────────────────────────────────────────────

/// The string stored in localStorage under key, or an Error if there isn't one.
@external(javascript, "./data_ffi.mjs", "storageGet")
pub fn storage_get(key: String) -> Result(String, Nil)

/// Store value in localStorage under key, replacing anything already there. If that
/// isn't possible, this logs the reason to the browser console.
@external(javascript, "./data_ffi.mjs", "storageSet")
pub fn storage_set(key: String, value: String) -> Nil

// ── The new-drawing prompt (data_ffi.mjs) ─────────────────────────────────────

/// Prompt the user to name a new drawing; "" (empty string) means they
/// cancelled or left it blank.
@external(javascript, "./data_ffi.mjs", "promptDrawingName")
pub fn prompt_drawing_name() -> String

const storage_key = "animator"

const record_separator = "\u{1E}"

const field_separator = "\u{1F}"

pub fn save_library(library: List(#(String, String)), selected: String) -> Nil {
  let records =
    list.map(library, fn(drawing) { drawing.0 <> field_separator <> drawing.1 })
  storage_set(storage_key, string.join([selected, ..records], record_separator))
}

pub fn load_library(
  defaults: List(#(String, String)),
) -> #(List(#(String, String)), String) {
  case storage_get(storage_key) {
    Ok(text) ->
      case string.split(text, record_separator) {
        [selected, ..records] -> {
          let library =
            list.filter_map(records, fn(record) {
              string.split_once(record, field_separator)
            })
          let library = merge_defaults(library, defaults)
          case library, list.key_find(library, selected) {
            [], _ -> first_of(defaults)
            _, Ok(_) -> #(library, selected)
            _, Error(_) -> first_of(library)
          }
        }
        _ -> first_of(defaults)
      }
    Error(_) -> first_of(defaults)
  }
}

// Drawings shipped with the app are added when a saved library does not already
// have that name, so a new example shows up beside drawings saved earlier.
fn merge_defaults(
  library: List(#(String, String)),
  defaults: List(#(String, String)),
) -> List(#(String, String)) {
  list.fold(defaults, library, fn(library, drawing) {
    case list.key_find(library, drawing.0) {
      // Replace a saved growing_tree that is still an older shipped copy.
      Ok(saved) ->
        case
          drawing.0 == "growing_tree"
          && !string.contains(saved, "follow > 0")
          || drawing.0 == "balls"
          && !string.contains(saved, "mixed sizes")
        {
          True ->
            list.map(library, fn(entry) {
              case entry.0 == drawing.0 {
                True -> drawing
                False -> entry
              }
            })
          False -> library
        }
      Error(_) -> list.append(library, [drawing])
    }
  })
}

fn first_of(
  library: List(#(String, String)),
) -> #(List(#(String, String)), String) {
  case library {
    [#(name, _), ..] -> #(library, name)
    [] -> #([], "")
  }
}
