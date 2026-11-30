'use client';

export default function AppError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="locked">
      <h3>Halaman ini gagal dimuat</h3>
      <p className="mute">Biasanya karena koneksi. Coba muat ulang. Kalau terus terjadi, kabari tim ASYM.</p>
      <button className="btn pri" onClick={reset}>Muat ulang</button>
    </div>
  );
}
