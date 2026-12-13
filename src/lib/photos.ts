/**
 * Tablet photos, taken once by whoever in the family has a smartphone.
 *
 * A photo is linked to her own words for the tablet ("വെള്ള ഗുളിക രാവിലെ",
 * "white tablet, morning"); it never replaces them. Two white tablets she
 * can't tell apart get two different pictures.
 *
 * Demo-grade storage, like the rest of the history: this browser only,
 * resized small so it fits in localStorage.
 */

"use client";

import { useEffect, useState } from "react";
import type { Medicine } from "./types";

const KEY = "orma-photos";
const EVENT = "orma-photos";

/** The tablet as she names it: label (name + when) if two share a name, else her name. */
export const photoKey = (m: Pick<Medicine, "spokenName" | "label">) => (m.label ?? m.spokenName).trim().toLowerCase();

export function loadPhotos(): Record<string, string> {
  if (typeof window === "undefined") return {};
  try {
    return JSON.parse(window.localStorage.getItem(KEY) ?? "{}") as Record<string, string>;
  } catch {
    return {};
  }
}

function write(all: Record<string, string>): boolean {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(all));
    window.dispatchEvent(new Event(EVENT));
    return true;
  } catch {
    return false; // storage full: the caller says so
  }
}

export const savePhoto = (key: string, dataUrl: string) => write({ ...loadPhotos(), [key]: dataUrl });
export function removePhoto(key: string) {
  const all = loadPhotos();
  delete all[key];
  write(all);
}

/** Shrinks a camera photo to at most 480 px and JPEG, so a few fit in storage. */
export function shrinkImage(file: File, max = 480): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Couldn't read the photo."));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("That file isn't a photo."));
      img.onload = () => {
        const scale = Math.min(1, max / Math.max(img.width, img.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        canvas.getContext("2d")?.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", 0.8));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

/** Photos, kept in step across the dashboard, the call screen and other tabs. */
export function usePhotos(): Record<string, string> {
  const [photos, setPhotos] = useState<Record<string, string>>({});
  useEffect(() => {
    const sync = () => setPhotos(loadPhotos());
    sync();
    window.addEventListener(EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);
  return photos;
}
