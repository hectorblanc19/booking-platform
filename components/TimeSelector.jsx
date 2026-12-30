"use client";

import { getPublicBusySlots } from "@/lib/public-booking-availability";
import { useState, useEffect } from "react";
import { supabase } from "@/lib/supabaseClient";
import { loadAppointmentPages } from "@/lib/business-appointments-pagination.mjs";

const t = {
  es: {
    loading: "Cargando horarios...",
    wait: "Por favor espera.",
    chooseTime: "Elige una hora",
    noTimes: "No hay horarios disponibles.",
  },
  en: {
    loading: "Loading time slots...",
    wait: "Please wait.",
    chooseTime: "Choose a time",
    noTimes: "No available time slots.",
  },
};

export default function TimeSelector({ selectedDate, onSelect, barber, lang }) {
  const [loading, setLoading] = useState(true);
  const [timeSlots, setTimeSlots] = useState([]);
  const [takenTimes, setTakenTimes] = useState([]);
  const [availabilityError, setAvailabilityError] = useState(false);
  const [retry, setRetry] = useState(0);

  const tr = t[lang];

  const generateSlots = () => {
    const slots = [];
    for (let hour = 9; hour <= 18; hour++) {
      const date = new Date(selectedDate);
      date.setHours(hour, 0, 0, 0);

      slots.push({
        label: date.toLocaleTimeString("en-US", {
          hour: "numeric",
          minute: "2-digit",
        }),
        value: date,
      });
    }
    return slots;
  };

  const loadTakenTimes = async () => {
    const formattedDate = selectedDate.toISOString().split("T")[0];

    const { data, error } = await getPublicBusySlots("barber", barber, formattedDate);

    if (error) {
      throw error;
    }

    // ⭐ Normalize Supabase time to match UI format
    const booked = data?.map((a) =>
      new Date("1970-01-01 " + a.time).toLocaleTimeString("en-US", {
        hour: "numeric",
        minute: "2-digit",
      })
    );

    return booked || [];
  };

  useEffect(() => {
    let active = true;

    setLoading(true);
    setAvailabilityError(false);

    async function load() {
      try {
        const booked = await loadTakenTimes();

        if (!active) return;

        setTakenTimes(booked);
        setTimeSlots(generateSlots());

      } catch (error) {
        if (!active) return;

        console.error("Availability lookup failed:", error);
        setTimeSlots([]);
        setAvailabilityError(true);

      } finally {
        if (active) setLoading(false);
      }
    }

    load();

    return () => { active = false; };
  }, [selectedDate, barber, retry]);

  if (loading) {
    return (
      <div className="mt-6 p-4 border rounded-xl bg-white shadow-sm">
        <h2 className="text-xl font-semibold mb-2">{tr.loading}</h2>
        <p className="text-gray-500">{tr.wait}</p>
      </div>
    );
  }

  if (availabilityError) {
    return (
      <div role="alert" className="mt-6 p-4">
        <p>
          {lang === "es"
            ? "No se pudo verificar la disponibilidad."
            : "Could not verify availability."}
        </p>
        <button
          className="underline"
          onClick={() => setRetry(value => value + 1)}
        >
          {lang === "es" ? "Reintentar" : "Retry"}
        </button>
      </div>
    );
  }

  // ⭐ Filter out taken slots
  const availableSlots = timeSlots.filter(
    (slot) => !takenTimes.includes(slot.label)
  );

  return (
    <div className="mt-6">
      <h2 className="text-xl font-semibold mb-4">{tr.chooseTime}</h2>

      {availableSlots.length === 0 && (
        <p className="text-gray-500">{tr.noTimes}</p>
      )}

      <div className="grid grid-cols-2 gap-4">
        {availableSlots.map((slot, index) => (
          <button
            key={index}
            onClick={() => onSelect(slot.value)}
            className="p-4 border rounded-xl shadow-sm bg-white hover:shadow-md transition text-left"
          >
            <p className="font-medium">{slot.label}</p>
          </button>
        ))}
      </div>
    </div>
  );
}
