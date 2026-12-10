import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { recommendPetSize } from "@/lib/size-guide";
import { createSessionServerClient } from "@/lib/supabase/server";

const petSchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().trim().min(1, "Pet name is required"),
  species: z.enum(["dog", "cat", "bird", "small_pet"]),
  breed: z.string().trim().optional().nullable(),
  birthday: z.string().optional().nullable(),
  weight_kg: z.number().min(0).nullable().optional(),
  chest_cm: z.number().min(0).nullable().optional(),
  back_length_cm: z.number().min(0).nullable().optional(),
  neck_cm: z.number().min(0).nullable().optional(),
  photo_url: z.string().trim().nullable().optional(),
});

export async function GET() {
  const supabase = await createSessionServerClient();
  if (!supabase) return NextResponse.json({ pets: [] });

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { data, error } = await supabase
    .from("pet_profiles")
    .select("*")
    .eq("user_id", user.id)
    .order("created_at", { ascending: true });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ pets: data ?? [] });
}

export async function POST(request: NextRequest) {
  const supabase = await createSessionServerClient();
  if (!supabase) {
    return NextResponse.json({ error: "Supabase not configured." }, { status: 500 });
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const parsed = petSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid pet details." },
      { status: 400 },
    );
  }

  const input = parsed.data;
  let recommendedSize: "XS" | "S" | "M" | "L" | "XL" | null = null;
  if (input.species === "dog" || input.species === "cat") {
    const calc = recommendPetSize({
      species: input.species,
      neckCm: input.neck_cm ?? null,
      chestCm: input.chest_cm ?? null,
      backLengthCm: input.back_length_cm ?? null,
      weightKg: input.weight_kg ?? null,
    });
    if (calc.status === "ok" && calc.recommendedSize) {
      recommendedSize = calc.recommendedSize;
    }
  }

  const { data, error } = await supabase
    .from("pet_profiles")
    .upsert({
      ...(input.id ? { id: input.id } : {}),
      user_id: user.id,
      name: input.name,
      species: input.species,
      breed: input.breed || null,
      birthday: input.birthday || null,
      weight_kg: input.weight_kg ?? null,
      chest_cm: input.chest_cm ?? null,
      back_length_cm: input.back_length_cm ?? null,
      neck_cm: input.neck_cm ?? null,
      recommended_size: recommendedSize,
      photo_url: input.photo_url || null,
    })
    .select("*")
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ pet: data });
}

export async function DELETE(request: NextRequest) {
  const supabase = await createSessionServerClient();
  if (!supabase) return NextResponse.json({ error: "Not configured" }, { status: 500 });

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const id = request.nextUrl.searchParams.get("id");
  if (!id) return NextResponse.json({ error: "Pet id required." }, { status: 400 });

  const { error } = await supabase
    .from("pet_profiles")
    .delete()
    .eq("id", id)
    .eq("user_id", user.id);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ ok: true });
}
