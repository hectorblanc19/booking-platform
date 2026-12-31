"use client";

import { use, useState, useEffect } from "react";

const TR = {
  en: {
    notFound: "Review invitation not available",
    alreadyRated: "Thank you for your review",
    alreadyRatedText: "You already rated this appointment.",
    thanks: "Thank you!",
    thanksText: "Your review was submitted successfully.",
    title: "Rate your experience",
    placeholder: "Write a review (optional)",
    submit: "Submit Review",
    saving: "Submitting...",
    selectRating: "Please select a rating.",
    error: "Unable to submit your review. Please try again.",
    loading: "Loading...",
    stars: "stars",
  },
  es: {
    notFound: "Invitación de reseña no disponible",
    alreadyRated: "Gracias por tu reseña",
    alreadyRatedText: "Ya calificaste esta cita.",
    thanks: "¡Gracias!",
    thanksText: "Tu reseña fue enviada correctamente.",
    title: "Califica tu experiencia",
    placeholder: "Escribe una reseña (opcional)",
    submit: "Enviar Reseña",
    saving: "Enviando...",
    selectRating: "Por favor selecciona una calificación.",
    error: "No se pudo enviar tu reseña. Inténtalo nuevamente.",
    loading: "Cargando...",
    stars: "estrellas",
  },
};

export default function RatePage({ params, searchParams }) {
  const { appointment_id } = use(params);
  const query = use(searchParams);

  const token = typeof query.token === "string" ? query.token : null;
  const requestedLang = query.lang === "en" ? "en" : "es";

  const [loading, setLoading] = useState(true);
  const [appointment, setAppointment] = useState(null);
  const [rating, setRating] = useState(0);
  const [review, setReview] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);

  const lang = appointment?.lang || requestedLang;
  const t = TR[lang];

  useEffect(() => {
    let active = true;

    async function load() {
      setLoading(true);
      setAppointment(null);
      setRating(0);
      setSubmitted(false);

      try {
        const qs = new URLSearchParams({ id: appointment_id });
        if (token) qs.set("token", token);

        const res = await fetch(`/api/rate/get?${qs}`, {
          cache: "no-store",
          referrerPolicy: "no-referrer",
        });

        if (!res.ok) return;

        const data = await res.json();

        if (active &&
            data.appointment_id === appointment_id &&
            ["es", "en"].includes(data.lang)) {
          setAppointment(data);
        }
      } catch {
        if (active) setAppointment(null);
      } finally {
        if (active) setLoading(false);
      }
    }

    load();
    return () => { active = false; };
  }, [appointment_id, token]);

  async function submitRating() {
    if (saving || !appointment) return;
    if (!rating) return alert(t.selectRating);

    setSaving(true);

    try {
      const res = await fetch("/api/ratings/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          appointment_id,
          review_token: token,
          rating,
          review_text: review,
        }),
      });

      const data = await res.json();

      if (res.ok && data.success) {
        setSubmitted(true);
      } else if (data.code === "ALREADY_RATED") {
        setAppointment(a => ({ ...a, rating_submitted: true }));
      } else {
        alert(t.error);
      }
    } catch {
      alert(t.error);
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <p className="p-6">{t.loading}</p>;

  if (!appointment) {
    return <h2 className="p-6 text-center text-xl font-bold">{t.notFound}</h2>;
  }

  if (appointment.rating_submitted) {
    return (
      <div className="p-6 text-center">
        <h2 className="text-xl font-bold">{t.alreadyRated}</h2>
        <p>{t.alreadyRatedText}</p>
      </div>
    );
  }

  if (submitted) {
    return (
      <div className="p-6 text-center">
        <div className="animate-bounce text-green-500 text-6xl">✔</div>
        <h2 className="text-2xl font-bold mb-4">{t.thanks}</h2>
        <p>{t.thanksText}</p>
      </div>
    );
  }

  return (
    <div className="p-6 max-w-lg mx-auto">
      <h2 className="text-2xl font-bold mb-4">{t.title}</h2>

      <div className="flex gap-2 mb-4">
        {[1, 2, 3, 4, 5].map(star => (
          <button
            key={star}
            type="button"
            aria-label={`${star} ${t.stars}`}
            aria-pressed={rating === star}
            onClick={() => setRating(star)}
            className={`text-4xl transition-all ${
              rating >= star ? "text-yellow-400" : "text-gray-300"
            }`}
          >
            {rating >= star ? "★" : "☆"}
          </button>
        ))}
      </div>

      <textarea
        className="w-full p-3 border rounded mb-4"
        rows={4}
        maxLength={2000}
        placeholder={t.placeholder}
        value={review}
        onChange={e => setReview(e.target.value)}
      />

      <button
        disabled={saving}
        onClick={submitRating}
        className="w-full bg-blue-600 text-white py-3 rounded-lg font-semibold disabled:opacity-50"
      >
        {saving ? t.saving : t.submit}
      </button>
    </div>
  );
}
