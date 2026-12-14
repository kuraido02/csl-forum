import { useState, useRef, useEffect } from "react";

const ALLOWED = ["image/jpeg", "image/png", "image/webp", "image/gif"];
const MAX_BYTES = 5 * 1024 * 1024; // 5 MB, like the contract

// A list of pictures the person has chosen but not uploaded yet.
// max = how many more pictures may still be added.
function useImageList(max, limitMessage = "You can add up to 5 pictures.") {
  const [items, setItems] = useState([]); // each: { key, file, url }
  const [error, setError] = useState("");
  const nextKey = useRef(1);

  // A ref always holds the newest list, so the cleanup below can see it.
  const itemsRef = useRef(items);
  itemsRef.current = items;

  // When the page closes, free the temporary preview addresses.
  useEffect(() => {
    return () => itemsRef.current.forEach((i) => URL.revokeObjectURL(i.url));
  }, []);

  function add(fileList) {
    const accepted = [];
    let problem = "";

    for (const file of Array.from(fileList)) {
      if (!ALLOWED.includes(file.type)) {
        problem = `"${file.name}" is not a JPG, PNG, WebP or GIF picture.`;
        continue;
      }
      if (file.size > MAX_BYTES) {
        problem = `"${file.name}" is bigger than 5 MB.`;
        continue;
      }
      if (items.length + accepted.length >= max) {
        problem = limitMessage;
        break;
      }
      accepted.push({ key: nextKey.current++, file, url: URL.createObjectURL(file) });
    }

    if (accepted.length > 0) setItems((list) => [...list, ...accepted]);
    setError(problem);
  }

  function remove(key) {
    const gone = itemsRef.current.find((i) => i.key === key);
    if (gone) URL.revokeObjectURL(gone.url);
    setItems((list) => list.filter((i) => i.key !== key));
    setError("");
  }

  function clear() {
    itemsRef.current.forEach((i) => URL.revokeObjectURL(i.url));
    setItems([]);
    setError("");
  }

  return { items, add, remove, clear, error };
}

export default useImageList;