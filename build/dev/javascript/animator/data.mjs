//# sourceMappingURL=data.mjs.map
import * as $list from "../gleam_stdlib/gleam/list.mjs";
import * as $string from "../gleam_stdlib/gleam/string.mjs";
import {
  storageGet as storage_get,
  storageSet as storage_set,
  promptDrawingName as prompt_drawing_name,
} from "./data_ffi.mjs";
import {
  Ok,
  Empty as $Empty,
  List$Empty$const as $List$Empty$const,
  prepend as listPrepend,
} from "./gleam.mjs";

export { prompt_drawing_name, storage_get, storage_set };

const record_separator = "\u{1E}";

const storage_key = "animator";

const field_separator = "\u{1F}";

export function save_library(library, selected) {
  let records = $list.map(
    library,
    (drawing) => { return (drawing[0] + field_separator) + drawing[1]; },
  );
  return storage_set(
    storage_key,
    $string.join(listPrepend(selected, records), record_separator),
  );
}

function first_of(library) {
  if (library instanceof $Empty) {
    return [$List$Empty$const, ""];
  } else {
    let name = library.head[0];
    return [library, name];
  }
}

function merge_defaults(library, defaults) {
  return $list.fold(
    defaults,
    library,
    (library, drawing) => {
      let $ = $list.key_find(library, drawing[0]);
      if ($ instanceof Ok) {
        let saved = $[0];
        let $1 = ((drawing[0] === "growing_tree") && !$string.contains(
          saved,
          "follow > 0",
        )) || ((drawing[0] === "balls") && !$string.contains(
          saved,
          "mixed sizes",
        ));
        if ($1) {
          return $list.map(
            library,
            (entry) => {
              let $2 = entry[0] === drawing[0];
              if ($2) {
                return drawing;
              } else {
                return entry;
              }
            },
          );
        } else {
          return library;
        }
      } else {
        return $list.append(library, listPrepend(drawing, $List$Empty$const));
      }
    },
  );
}

export function load_library(defaults) {
  let $ = storage_get(storage_key);
  if ($ instanceof Ok) {
    let text = $[0];
    let $1 = $string.split(text, record_separator);
    if ($1 instanceof $Empty) {
      return first_of(defaults);
    } else {
      let selected = $1.head;
      let records = $1.tail;
      let library = $list.filter_map(
        records,
        (record) => { return $string.split_once(record, field_separator); },
      );
      let library$1 = merge_defaults(library, defaults);
      let $2 = $list.key_find(library$1, selected);
      if (library$1 instanceof $Empty) {
        return first_of(defaults);
      } else if ($2 instanceof Ok) {
        return [library$1, selected];
      } else {
        return first_of(library$1);
      }
    }
  } else {
    return first_of(defaults);
  }
}
