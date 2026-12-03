// src/services/galleryService.js
import { db } from "../config/firebase";
import { collection, getDocs, query, orderBy } from "firebase/firestore";

// 'gallery' किंवा 'gallary' दोन्ही स्पेलिंग्स आपोआप वाचेल
const localImages = import.meta.glob(
  [
    "/src/assets/gallery/**/*.{jpg,jpeg,png,webp,JPG,JPEG,PNG,WEBP}",
    "/src/assets/gallary/**/*.{jpg,jpeg,png,webp,JPG,JPEG,PNG,WEBP}"
  ],
  { eager: true }
);

// फाईल नावातील नंबर काढणे (उदा. "1.jpg" -> 1, "photo_12.png" -> 12)
const extractFileNumber = (filename) => {
  const match = filename.match(/\d+/);
  return match ? parseInt(match[0], 10) : 999999;
};

const loadAutoLocalGallery = () => {
  const rawList = [];

  for (const path in localImages) {
    const mod = localImages[path];
    const mediaUrl = mod?.default || mod;

    const parts = path.split("/");
    const filename = parts.pop();
    const folderOrYear = parts.pop();
    const parentFolder = parts.pop();

    const isYear = /^\d{4}$/.test(folderOrYear);
    const year = isYear ? folderOrYear : "2013";
    const rawCategory = isYear ? parentFolder : folderOrYear;

    let eventName = "दीपोत्सव";
    let category = "दीपोत्सव";

    if (rawCategory && rawCategory.toLowerCase().includes("cricket")) {
      eventName = "BOXT20 क्रिकेट";
      category = "BOXT20 क्रिकेट";
    }

    rawList.push({
      year: String(year),
      eventName: eventName,
      category: category,
      type: "photo",
      mediaUrl: mediaUrl,
      filename: filename,
      fileNumber: extractFileNumber(filename),
      caption: `${eventName} ${year}`
    });
  }

  // १, २, ३, ४... या नैसर्गिक संख्यात्मक क्रमाने सॉर्ट करणे
  rawList.sort((a, b) => {
    if (a.year !== b.year) {
      return Number(b.year) - Number(a.year); // आधी नवीन वर्ष
    }
    return a.fileNumber - b.fileNumber; // १, २, ३, ४... चढता क्रम
  });

  return rawList.map((item, idx) => ({
    id: `local-${item.year}-${item.fileNumber}-${idx}`,
    ...item
  }));
};

export const getGalleryItems = async () => {
  const localItems = loadAutoLocalGallery();

  try {
    const q = query(collection(db, "gallery"), orderBy("createdAt", "desc"));
    const snapshot = await getDocs(q);
    const firestoreData = snapshot.docs.map((doc) => ({
      id: doc.id,
      ...doc.data()
    }));

    if (firestoreData.length > 0) {
      return [...firestoreData, ...localItems];
    }
    return localItems;
  } catch (error) {
    console.warn("Firestore fallback to local gallery:", error);
    return localItems;
  }
};