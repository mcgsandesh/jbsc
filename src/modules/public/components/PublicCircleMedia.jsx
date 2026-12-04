// src/modules/public/components/PublicCircleMedia.jsx
import React, { useState, useEffect } from "react";

function getMediaSrc(obj = {}) {
  return (
    obj?.logoUrl ||
    obj?.photoUrl ||
    obj?.avatarUrl ||
    obj?.imageUrl ||
    obj?.logo ||
    obj?.photo ||
    obj?.avatar ||
    obj?.image ||
    ""
  );
}

export default function PublicCircleMedia({
  name = "",
  obj = null,
  sizeClass = "w-8 h-8",
  ringClass = "border-slate-700"
}) {
  const [imgErr, setImgErr] = useState(false);
  const src = getMediaSrc(obj || {});

  useEffect(() => {
    setImgErr(false);
  }, [src]);

  const initials =
    String(name || obj?.name || "?")
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() || "")
      .join("") || "?";

  if (src && !imgErr) {
    return (
      <img
        src={src}
        alt={name || obj?.name || "Media"}
        onError={() => setImgErr(true)}
        className={`${sizeClass} rounded-full object-cover object-top bg-black border ${ringClass} shrink-0`}
      />
    );
  }

  return (
    <span
      className={`${sizeClass} rounded-full bg-slate-800 border ${ringClass} text-amber-300 text-[10px] font-black flex items-center justify-center shrink-0`}
    >
      {initials}
    </span>
  );
}