"use client";

import { useEffect } from "react";

/**
 * Прокручивает к якорю после загрузки страницы. Браузер сам этого не делает,
 * если вместо страницы сначала показывался loading.tsx: в момент перехода
 * элемента с нужным id ещё нет. Ставится рядом с элементом-якорем.
 */
export default function ScrollToHash({ id }: { id: string }) {
  useEffect(() => {
    if (window.location.hash !== `#${id}`) return;
    document.getElementById(id)?.scrollIntoView({ block: "start" });
  }, [id]);
  return null;
}
