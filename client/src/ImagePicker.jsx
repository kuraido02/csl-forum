import "./ImagePicker.css";
import { fileUrl } from "./auth";

// list = what useImageList gives. existing = pictures already saved (edit page only).
function ImagePicker({
  list, max, existing = [], removedIds = [],
  onRemoveExisting, onRestoreExisting, serverError,
}) {
  const keptCount = existing.filter((i) => !removedIds.includes(i.id)).length;
  const total = keptCount + list.items.length;
  const message = list.error || serverError;

  function handleChange(e) {
    list.add(e.target.files);
    e.target.value = ""; // lets the same file be chosen again later
  }

  return (
    <div className="ip">
      <div className="ip-grid">
        {/* Pictures already saved on the post */}
        {existing.map((img) => {
          const removed = removedIds.includes(img.id);
          return (
            <div key={img.id} className={"ip-item" + (removed ? " removed" : "")}>
              <img src={fileUrl(img.url)} alt="" />
              {removed ? (
                <button type="button" className="ip-undo"
                  onClick={() => onRestoreExisting(img.id)}>Undo</button>
              ) : (
                <button type="button" className="ip-x" aria-label="Remove picture"
                  onClick={() => onRemoveExisting(img.id)}>×</button>
              )}
            </div>
          );
        })}

        {/* Pictures chosen just now */}
        {list.items.map((item) => (
          <div key={item.key} className="ip-item">
            <img src={item.url} alt="" />
            <button type="button" className="ip-x" aria-label="Remove picture"
              onClick={() => list.remove(item.key)}>×</button>
          </div>
        ))}

        {total < max && (
          <label className="ip-add">
            <span>+</span>
            <small>Add</small>
            <input type="file" multiple hidden
              accept="image/jpeg,image/png,image/webp,image/gif"
              onChange={handleChange} />
          </label>
        )}
      </div>

      <p className="hint">
        {total}/{max} pictures • JPG, PNG, WebP or GIF, up to 5 MB each. The first one shows on the cards.
      </p>
      {message && <p className="field-error">{message}</p>}
    </div>
  );
}

export default ImagePicker;