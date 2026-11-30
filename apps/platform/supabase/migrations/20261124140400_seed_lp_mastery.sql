-- ========== Seed: Batch 01, LP Mastery curriculum, quizzes, schedule, channels, pools ==========
do $$
declare
  v_cohort uuid; v_course uuid; v_level uuid; v_lesson uuid; v_quiz uuid; v_q uuid;
  lv jsonb; ls jsonb; qq jsonb; i int; j int; k int;
  curriculum jsonb := $j$[
    {"code":"L0","title":"Fondasi investasi","weeks":"Minggu 1–2","lessons":[
      ["Risiko, return, dan asimetri","video",14],["Kenapa portofolio saham bisa nyangkut","video",18],
      ["Ukuran posisi & batas rugi","video",16],["Jurnal investasi pertama","practice",10],["Kuis L0","quiz",8]]},
    {"code":"L1","title":"Crypto & DeFi","weeks":"Minggu 3–4","lessons":[
      ["Wallet, seed phrase, keamanan","video",22],["Stablecoin & on/off-ramp di Indonesia","video",17],
      ["DEX vs exchange terpusat","video",15],["Praktik: swap pertama di testnet","practice",25],["Kuis L1","quiz",10]]},
    {"code":"L2","title":"AMM & LP dasar","weeks":"Minggu 5–7","lessons":[
      ["Cara kerja x·y=k","video",19],["Fee, volume, dan APR yang jujur","video",21],
      ["Impermanent loss tanpa rumus seram","video",24],["Praktik: LP full range","practice",30],
      ["Live review posisi","live",60],["Kuis L2","quiz",12]]},
    {"code":"L3","title":"Concentrated liquidity","weeks":"Minggu 8–10","lessons":[
      ["Tick, range, dan efisiensi modal","video",23],["Memilih range dari volatilitas","video",26],
      ["Out of range: apa yang terjadi","video",18],["Rebalance: kapan dan berapa biayanya","video",22],
      ["Praktik: posisi ETH/USDC","practice",35],["Ujian L3 (syarat Agent)","quiz",20]]},
    {"code":"L4","title":"Strategi lanjutan & otomasi","weeks":"Minggu 11–12","lessons":[
      ["Hedging posisi LP","video",27],["Portofolio multi-pool","video",24],["Otomasi dengan ASYM Agent","video",20],
      ["Proyek akhir: sistem LP pribadi","practice",45],["Presentasi & sertifikasi","live",90]]}
  ]$j$;
  -- quizzes: [prompt, [options], correct_index (0-based)]
  quizzes jsonb := $j${
    "L0":{"pass":70,"q":[
      ["Apa arti peluang asimetris?",["Potensi untung dan rugi sama besar","Peluang tanpa risiko sama sekali","Rugi terbatas dan terukur, potensi hasil jauh lebih besar","Peluang yang hanya ada untuk investor besar"],2],
      ["Modal Rp 100 juta, batas risiko 2% per posisi. Berapa rugi maksimal di satu posisi?",["Rp 2 juta","Rp 200 ribu","Rp 20 juta","Tidak perlu batas"],0],
      ["Saham turun 50%. Berapa kenaikan yang dibutuhkan untuk kembali ke modal awal?",["50%","75%","150%","100%"],3],
      ["Fungsi utama jurnal investasi adalah...",["Mencatat alasan, hasil, dan pelajaran tiap keputusan","Memamerkan profit","Menyimpan seed phrase","Memprediksi harga"],0]]},
    "L1":{"pass":70,"q":[
      ["Siapa yang boleh tahu seed phrase kamu?",["Admin exchange","Mentor ASYM","Support wallet resmi","Tidak ada siapa pun"],3],
      ["Apa beda utama DEX dan exchange terpusat?",["DEX selalu lebih murah","Di DEX kamu memegang aset sendiri dan bertransaksi lewat smart contract","Exchange terpusat tidak punya biaya","DEX diawasi bank"],1],
      ["Stablecoin USDC dirancang untuk...",["Mengikuti nilai 1 dolar AS","Naik nilainya setiap tahun","Mengikuti harga emas","Membayar bunga otomatis"],0],
      ["Sebelum approve token ke sebuah kontrak, yang paling penting dicek adalah...",["Warna logonya","Jumlah follower akunnya","Alamat kontrak dan jumlah allowance","Harga gas saja"],2]]},
    "L2":{"pass":70,"q":[
      ["Di AMM x·y=k, apa yang terjadi pada harga ETH di pool jika banyak orang membeli ETH?",["Turun","Tetap","Naik, karena ETH di pool berkurang","Pool ditutup"],2],
      ["Impermanent loss adalah...",["Biaya gas","Selisih nilai posisi LP dibanding sekadar menyimpan kedua aset","Fee untuk protokol","Kerugian karena hack"],1],
      ["Harga salah satu aset naik 2x di pool 50/50 full range. Kira-kira berapa IL-nya?",["Sekitar 5,7%","0%","Sekitar 25%","50%"],0],
      ["APR yang ditampilkan sebuah pool biasanya...",["Dijamin","Sudah dikurangi IL","Sama untuk semua pool","Dihitung dari fee masa lalu dan bisa berubah"],3]]},
    "L3":{"pass":80,"q":[
      ["Posisi ETH/USDC range 3.000–3.400. Harga turun ke 2.900. Apa yang terjadi?",["Posisi tetap menghasilkan fee","Posisi berhenti menghasilkan fee dan seluruhnya menjadi ETH","Posisi otomatis ditutup protokol","Seluruh dana menjadi USDC"],1],
      ["Range dipersempit dari ±20% ke ±5%. Apa efeknya?",["Fee per dolar turun","Risiko IL hilang","Fee per dolar naik, tapi lebih sering keluar range","Tidak ada bedanya"],2],
      ["Harga naik melewati batas atas range. Posisimu sekarang berisi...",["Semua USDC","Semua ETH","50/50","Kosong"],0],
      ["Kapan rebalance layak dilakukan?",["Setiap jam","Setiap harga bergerak 1%","Tidak pernah","Saat tambahan fee yang diharapkan lebih besar dari biaya gas, swap, dan slippage"],3],
      ["Fee tier 0,05% paling cocok untuk...",["Pasangan likuid bervolume besar seperti ETH/USDC","Token baru yang sangat volatil","Pool dengan volume kecil","Semua pool"],0]]}
  }$j$;
begin
  insert into public.cohorts (name, starts_on, ends_on) values ('Batch 01', '2026-10-13', '2027-01-04') returning id into v_cohort;
  insert into public.courses (slug, title, description, min_tier)
  values ('lp-mastery', 'LP Mastery', 'Program Liquidity Providing 12 minggu, 5 level.', 'academy') returning id into v_course;

  for i in 0 .. jsonb_array_length(curriculum) - 1 loop
    lv := curriculum->i;
    insert into public.levels (course_id, code, title, weeks_label, position)
    values (v_course, lv->>'code', lv->>'title', lv->>'weeks', i) returning id into v_level;
    for j in 0 .. jsonb_array_length(lv->'lessons') - 1 loop
      ls := lv->'lessons'->j;
      insert into public.lessons (level_id, position, title, kind, duration_min, is_free_preview, is_agent_gate)
      values (v_level, j, ls->>0, (ls->>1)::public.lesson_kind, (ls->>2)::int,
              (lv->>'code' = 'L0' and j < 2), (lv->>'code' = 'L3' and ls->>1 = 'quiz'))
      returning id into v_lesson;
      insert into public.lesson_content (lesson_id) values (v_lesson);
      if ls->>1 = 'quiz' then
        insert into public.quizzes (lesson_id, pass_score) values (v_lesson, (quizzes->(lv->>'code')->>'pass')::int) returning id into v_quiz;
        for k in 0 .. jsonb_array_length(quizzes->(lv->>'code')->'q') - 1 loop
          qq := quizzes->(lv->>'code')->'q'->k;
          insert into public.quiz_questions (quiz_id, position, prompt, options)
          values (v_quiz, k + 1, qq->>0, qq->1) returning id into v_q;
          insert into private.quiz_keys (question_id, correct_index) values (v_q, (qq->>2)::int);
        end loop;
      elsif ls->>1 = 'practice' then
        insert into public.assignments (course_id, lesson_id, cohort_id, title, description, due_at)
        values (v_course, v_lesson, v_cohort, ls->>0,
                'Kumpulkan ringkasan langkah, angka, dan alasanmu. Sertakan link transaksi atau screenshot (alamat wallet disensor).',
                ('2026-10-13'::date + case lv->>'code' when 'L0' then 13 when 'L1' then 27 when 'L2' then 48 when 'L3' then 69 else 83 end
                 + time '23:59') at time zone 'Asia/Jakarta');
      end if;
    end loop;
  end loop;

  insert into public.events (title, kind, starts_at, ends_at, min_tier, cohort_id, description) values
    ('Kickoff L1: crypto & DeFi', 'live', '2026-10-27 19:30+07', '2026-10-27 21:00+07', 'academy', v_cohort, null),
    ('Live review L1: keamanan wallet', 'live', '2026-11-05 19:30+07', '2026-11-05 21:00+07', 'academy', v_cohort, null),
    ('Kickoff L2: AMM & LP dasar', 'live', '2026-11-11 19:30+07', '2026-11-11 21:00+07', 'academy', v_cohort, null),
    ('Live review posisi L2', 'live', '2026-11-26 19:30+07', '2026-11-26 21:00+07', 'academy', v_cohort, 'Bawa posisi LP full range kamu, untung dan ruginya.'),
    ('Office hour Circle', 'circle', '2026-11-29 20:00+07', '2026-11-29 21:00+07', 'circle', null, 'Tanya jawab terbuka untuk anggota Circle.'),
    ('Kickoff L3: concentrated liquidity', 'live', '2026-12-03 19:30+07', '2026-12-03 21:00+07', 'academy', v_cohort, null),
    ('Sesi 1:1 dengan mentor', 'private', '2026-12-05 19:00+07', '2026-12-05 20:00+07', 'private', null, 'Pilih slot lewat link undangan.');

  insert into public.channels (slug, name, description, min_tier, requires_agent, is_announcement, cohort_id, position) values
    ('pengumuman', 'pengumuman', 'Info resmi dari tim ASYM.', 'circle', false, true, null, 0),
    ('umum', 'umum', 'Ngobrol santai seputar LP dan investasi.', 'circle', false, false, null, 1),
    ('review-posisi', 'review-posisi', 'Bagikan posisi, untung dan ruginya. Tanpa sinyal.', 'circle', false, false, null, 2),
    ('tanya-mentor', 'tanya-mentor', 'Pertanyaan untuk mentor, dijawab tiap hari kerja.', 'circle', false, false, null, 3),
    ('batch-01', 'batch-01', 'Khusus peserta LP Mastery Batch 01.', 'academy', false, false, v_cohort, 4),
    ('agent-users', 'agent-users', 'Diskusi pengguna ASYM Agent.', 'academy', true, false, null, 5);

  insert into public.agent_pools (pair, fee_bps, chain, dex, volatility, position) values
    ('ETH/USDC', 5, 'Arbitrum', 'Uniswap v3', 'sedang', 0),
    ('WBTC/ETH', 5, 'Arbitrum', 'Uniswap v3', 'sedang', 1),
    ('USDC/USDT', 1, 'Base', 'Uniswap v3', 'rendah', 2);
end $$;
