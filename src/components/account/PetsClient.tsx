"use client";

import Image from "next/image";
import { useState, type FormEvent } from "react";
import imageCompression from "browser-image-compression";
import { PawPrint, Plus, Trash2, Upload } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import type { AppLocale } from "@/lib/config";
import { validateImageUpload } from "@/lib/admin/upload-validation";
import { useShopStore } from "@/store/shop";
import type { PetProfileRow, PetType } from "@/types/db";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input, Select } from "@/components/ui/FormFields";
import { useToast } from "@/components/ui/Toast";

export function PetsClient({
  locale,
  initialPets,
}: {
  locale: AppLocale | string;
  initialPets: PetProfileRow[];
}) {
  const t = useTranslations("account");
  const { toast } = useToast();
  const setActivePet = useShopStore((s) => s.setActivePet);

  const [pets, setPets] = useState<PetProfileRow[]>(initialPets);
  const [name, setName] = useState("");
  const [species, setSpecies] = useState<PetType>("dog");
  const [breed, setBreed] = useState("");
  const [birthday, setBirthday] = useState("");
  const [weightKg, setWeightKg] = useState("");
  const [neckCm, setNeckCm] = useState("");
  const [chestCm, setChestCm] = useState("");
  const [backCm, setBackCm] = useState("");
  const [photoUrl, setPhotoUrl] = useState("");
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);

  const handlePhotoUpload = async (file: File | undefined) => {
    if (!file) return;
    const check = validateImageUpload({ name: file.name, type: file.type, size: file.size }, "raw");
    if (!check.ok) {
      toast(check.error, "error");
      return;
    }

    setUploading(true);
    try {
      const compressed = await imageCompression(file, {
        maxWidthOrHeight: 1200,
        maxSizeMB: 1,
        fileType: "image/webp",
        initialQuality: 0.85,
        useWebWorker: true,
      });
      const fd = new FormData();
      fd.append("file", new File([compressed], "pet.webp", { type: "image/webp" }));
      fd.append("kind", "pet");
      const res = await fetch("/api/account/upload", { method: "POST", body: fd });
      const data = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !data.url) {
        toast(data.error ?? "Upload failed", "error");
        return;
      }
      setPhotoUrl(data.url);
      toast(t("petPhotoUploaded"));
    } finally {
      setUploading(false);
    }
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    try {
      const parseNum = (v: string) => (v.trim() ? Number.parseFloat(v) : null);
      const res = await fetch("/api/account/pets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          species,
          breed: breed.trim() || null,
          birthday: birthday || null,
          weight_kg: parseNum(weightKg),
          neck_cm: parseNum(neckCm),
          chest_cm: parseNum(chestCm),
          back_length_cm: parseNum(backCm),
          photo_url: photoUrl || null,
        }),
      });
      const data = (await res.json()) as { pet?: PetProfileRow; error?: string };
      if (!res.ok || !data.pet) {
        toast(data.error ?? "Failed to save pet", "error");
        return;
      }
      setPets((prev) => [...prev, data.pet!]);
      setActivePet({
        name: data.pet.name,
        species: data.pet.species,
        recommendedSize: data.pet.recommended_size,
      });
      setName("");
      setBreed("");
      setBirthday("");
      setWeightKg("");
      setNeckCm("");
      setChestCm("");
      setBackCm("");
      setPhotoUrl("");
      toast(t("petSaved", { name: data.pet.name }));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (pet: PetProfileRow) => {
    const res = await fetch(`/api/account/pets?id=${pet.id}`, { method: "DELETE" });
    if (!res.ok) return;
    const remaining = pets.filter((p) => p.id !== pet.id);
    setPets(remaining);
    const first = remaining[0];
    setActivePet(
      first
        ? { name: first.name, species: first.species, recommendedSize: first.recommended_size }
        : null,
    );
    toast(t("petDeleted"));
  };

  return (
    <main className="mx-auto max-w-5xl space-y-8 px-4 py-8 sm:px-6 lg:px-8 text-start">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold text-chocolate">{t("petsTitle")}</h1>
          <p className="text-sm text-chocolate-soft">{t("petsSubtitle")}</p>
        </div>
        <Link
          href="/account"
          className="rounded-full bg-peach px-4 py-2 text-xs font-bold text-chocolate"
        >
          {t("backToAccount")}
        </Link>
      </div>

      {/* Add Pet Form */}
      <form
        onSubmit={handleSave}
        className="space-y-4 rounded-[24px] border border-chocolate/10 bg-white p-6 shadow-paw-soft"
      >
        <h2 className="font-display text-lg font-bold text-chocolate">{t("addPetTitle")}</h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Input
            id="pet-name"
            required
            label={t("petNameLabel")}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <Select
            id="pet-species"
            label={t("petSpeciesLabel")}
            value={species}
            onChange={(e) => setSpecies(e.target.value as PetType)}
          >
            <option value="dog">{locale === "ar" ? "كلب" : "Dog"}</option>
            <option value="cat">{locale === "ar" ? "قط" : "Cat"}</option>
            <option value="bird">{locale === "ar" ? "طائر" : "Bird"}</option>
            <option value="small_pet">{locale === "ar" ? "حيوان صغير" : "Small Pet"}</option>
          </Select>
          <Input
            id="pet-breed"
            label={t("petBreedLabel")}
            value={breed}
            onChange={(e) => setBreed(e.target.value)}
          />
          <Input
            id="pet-bday"
            type="date"
            label={t("petBirthdayLabel")}
            value={birthday}
            onChange={(e) => setBirthday(e.target.value)}
          />
          <Input
            id="pet-neck"
            type="number"
            step="0.5"
            label={t("petNeckLabel")}
            value={neckCm}
            onChange={(e) => setNeckCm(e.target.value)}
          />
          <Input
            id="pet-chest"
            type="number"
            step="0.5"
            label={t("petChestLabel")}
            value={chestCm}
            onChange={(e) => setChestCm(e.target.value)}
          />
          <Input
            id="pet-back"
            type="number"
            step="0.5"
            label={t("petBackLabel")}
            value={backCm}
            onChange={(e) => setBackCm(e.target.value)}
          />
          <Input
            id="pet-weight"
            type="number"
            step="0.1"
            label={t("petWeightLabel")}
            value={weightKg}
            onChange={(e) => setWeightKg(e.target.value)}
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-peach px-4 py-2 text-xs font-bold text-chocolate hover:bg-blush/50">
            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{uploading ? "..." : photoUrl ? t("petPhotoReady") : t("petPhotoUpload")}</span>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="sr-only"
              onChange={(e) => void handlePhotoUpload(e.target.files?.[0])}
            />
          </label>

          <Button type="submit" variant="primary" loading={saving}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>{t("savePetButton")}</span>
          </Button>
        </div>
      </form>

      {/* Saved Pets */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {pets.map((pet) => (
          <div
            key={pet.id}
            className="flex items-start justify-between gap-4 rounded-[24px] border border-chocolate/10 bg-white p-5 shadow-paw-soft"
          >
            <div className="flex items-start gap-3.5">
              <div className="relative flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-full bg-peach text-blush-deep">
                {pet.photo_url ? (
                  <Image
                    src={pet.photo_url}
                    alt={pet.name}
                    fill
                    sizes="64px"
                    className="object-cover"
                  />
                ) : (
                  <PawPrint className="h-7 w-7" aria-hidden="true" />
                )}
              </div>

              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-display text-lg font-bold text-chocolate">{pet.name}</h3>
                  {pet.recommended_size && (
                    <Badge variant="bestseller">
                      {t("recommendedSizeBadge", { size: pet.recommended_size })}
                    </Badge>
                  )}
                </div>
                <p className="text-xs text-chocolate-soft">
                  {pet.species} {pet.breed ? `· ${pet.breed}` : ""}
                </p>
                {pet.recommended_size && (
                  <Link
                    href={`/shop/clothing?pet=${pet.species}&size=${pet.recommended_size}`}
                    className="mt-2 inline-block text-xs font-bold text-blush-deep hover:underline"
                  >
                    {t("shopForPet", { name: pet.name })} →
                  </Link>
                )}
              </div>
            </div>

            <button
              type="button"
              aria-label={`Remove ${pet.name}`}
              onClick={() => void handleDelete(pet)}
              className="rounded-full p-2 text-danger hover:bg-danger/10 cursor-pointer"
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        ))}
      </div>
    </main>
  );
}
