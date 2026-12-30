"use client";

import { useEffect, useMemo, useState } from "react";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { Plus, Pencil, Trash2, ArrowDownLeft, ArrowUpRight, LayoutDashboard, Wallet, ArrowLeftRight, Sparkles, Download } from "lucide-react";

type Income = { id: string; date: string; source: string; usd: number; rate: number; amount_idr: number };
type Movement = { id: string; date: string; description: string; type: "in" | "out"; amount: number; income_id?: string | null };
type Data = { incomes: Income[]; movements: Movement[]; opening: number };

const money = (n: number) => new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(n || 0);
const usd = (n: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(n || 0);
const today = () => new Date().toISOString().slice(0, 10);
const blank: Data = { incomes: [], movements: [], opening: 0 };

export default function Home() {
  const [data, setData] = useState<Data>(blank);
  const [ready, setReady] = useState(false);
  const [incomeForm, setIncomeForm] = useState({ date: today(), source: "", usd: "", rate: "" });
  const [moveForm, setMoveForm] = useState({ date: today(), description: "", type: "in" as "in" | "out", amount: "" });
  const [editingIncome, setEditingIncome] = useState<string | null>(null);
  const [editingMove, setEditingMove] = useState<string | null>(null);
  const [openingInput, setOpeningInput] = useState("0");
  const [notice, setNotice] = useState("");
  const supabase = useMemo<SupabaseClient | null>(() => {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    return url && key ? createClient(url, key) : null;
  }, []);

  useEffect(() => {
    let active = true;
    async function load() {
      if (supabase) {
        const [incomeResult, movementResult, settingsResult] = await Promise.all([
          supabase.from("team_income").select("*").order("date", { ascending: false }),
          supabase.from("team_movements").select("*").order("date", { ascending: false }),
          supabase.from("team_settings").select("*").eq("id", 1).maybeSingle()
        ]);
        const loadError = incomeResult.error || movementResult.error || settingsResult.error;
        if (loadError) {
          if (active) {
            setNotice("Gagal membaca data Supabase: " + loadError.message + ". Data tidak dihapus; periksa project URL, izin tabel, dan RLS.");
            setReady(true);
          }
          return;
        }
        if (active) {
          const opening = Number(settingsResult.data?.opening_balance || 0);
          setData({ incomes: (incomeResult.data || []) as Income[], movements: (movementResult.data || []) as Movement[], opening });
          setOpeningInput(String(opening));
        }
      } else {
        const raw = localStorage.getItem("keuangan-tim-v1");
        if (raw && active) {
          const saved = JSON.parse(raw) as Data;
          const existingLinks = new Set((saved.movements || []).map(x => x.income_id).filter(Boolean));
          const autoMovements: Movement[] = (saved.incomes || [])
            .filter(x => !existingLinks.has(x.id))
            .map(x => ({
              id: crypto.randomUUID(),
              date: x.date,
              description: `Pendapatan: ${x.source}`,
              type: "in",
              amount: Number(x.amount_idr),
              income_id: x.id
            }));
          setData({ ...saved, movements: [...autoMovements, ...(saved.movements || [])] });
        }
      }
      if (active) setReady(true);
    }
    load();
    return () => { active = false; };
  }, [supabase]);

  useEffect(() => {
    if (ready && !supabase) localStorage.setItem("keuangan-tim-v1", JSON.stringify(data));
  }, [data, ready, supabase]);

  async function saveIncome(e: React.FormEvent) {
    e.preventDefault();
    const usdValue = Number(incomeForm.usd), rate = Number(incomeForm.rate);
    if (!incomeForm.source.trim() || usdValue <= 0 || rate <= 0) return;
    const incomeId = editingIncome || crypto.randomUUID();
    const row = { id: incomeId, date: incomeForm.date, source: incomeForm.source.trim(), usd: usdValue, rate, amount_idr: Math.round(usdValue * rate) };
    const linkedMovement = { date: row.date, description: `Pendapatan: ${row.source}`, type: "in" as const, amount: row.amount_idr, income_id: incomeId };
    if (supabase) {
      const result = editingIncome
        ? await supabase.from("team_income").update(row).eq("id", editingIncome)
        : await supabase.from("team_income").insert(row);
      if (result.error) { setNotice(result.error.message); return; }
      const linked = await supabase.from("team_movements").select("id").eq("income_id", incomeId).maybeSingle();
      if (linked.error) { setNotice(linked.error.message); return; }
      const movementResult = linked.data
        ? await supabase.from("team_movements").update(linkedMovement).eq("id", linked.data.id)
        : await supabase.from("team_movements").insert(linkedMovement);
      if (movementResult.error) { setNotice("Pendapatan tersimpan, tetapi mutasi otomatis gagal: " + movementResult.error.message); await refresh(); return; }
    }
    setData(d => {
      const movements = d.movements.some(x => x.income_id === incomeId)
        ? d.movements.map(x => x.income_id === incomeId ? { ...x, ...linkedMovement } : x)
        : [{ ...linkedMovement, id: crypto.randomUUID() }, ...d.movements];
      return { ...d, incomes: editingIncome ? d.incomes.map(x => x.id === editingIncome ? row : x) : [row, ...d.incomes], movements };
    });
    setIncomeForm({ date: today(), source: "", usd: "", rate: "" }); setEditingIncome(null); setNotice("Pendapatan tersimpan.");
    await refresh();
  }
  async function saveMovement(e: React.FormEvent) {
    e.preventDefault();
    const amount = Number(moveForm.amount);
    if (!moveForm.description.trim() || amount <= 0) return;
    const row = { date: moveForm.date, description: moveForm.description.trim(), type: moveForm.type, amount };
    if (supabase) {
      const result = editingMove
        ? await supabase.from("team_movements").update(row).eq("id", editingMove)
        : await supabase.from("team_movements").insert(row);
      if (result.error) { setNotice(result.error.message); return; }
    }
    setData(d => ({ ...d, movements: editingMove ? d.movements.map(x => x.id === editingMove ? { ...row, id: editingMove } : x) : [{ ...row, id: crypto.randomUUID() }, ...d.movements] }));
    setMoveForm({ date: today(), description: "", type: "in", amount: "" }); setEditingMove(null); setNotice("Mutasi tersimpan.");
    await refresh();
  }
  async function refresh() {
    if (!supabase) return;
    const [{ data: inc }, { data: mov }, { data: settings }] = await Promise.all([
      supabase.from("team_income").select("*").order("date", { ascending: false }),
      supabase.from("team_movements").select("*").order("date", { ascending: false }),
      supabase.from("team_settings").select("*").eq("id", 1).maybeSingle()
    ]);
    const opening = Number(settings?.opening_balance || 0); setData({ incomes: (inc || []) as Income[], movements: (mov || []) as Movement[], opening }); setOpeningInput(String(opening));
  }
  async function deleteRow(kind: "income" | "movement", id: string) {
    if (!confirm("Hapus transaksi ini?")) return;
    if (supabase) {
      if (kind === "income") {
        const linkedDelete = await supabase.from("team_movements").delete().eq("income_id", id);
        if (linkedDelete.error) { setNotice(linkedDelete.error.message); return; }
      }
      const result = await supabase.from(kind === "income" ? "team_income" : "team_movements").delete().eq("id", id);
      if (result.error) { setNotice(result.error.message); return; }
    }
    setData(d => kind === "income"
      ? { ...d, incomes: d.incomes.filter(x => x.id !== id), movements: d.movements.filter(x => x.income_id !== id) }
      : { ...d, movements: d.movements.filter(x => x.id !== id) });
    setNotice("Transaksi dihapus.");
  }
  async function exportExcel(mode: "all" | "movements" = "all") {
    try {
      const XLSX = await import("xlsx-js-style");
      const wb = XLSX.utils.book_new();
      const titleStyle = { font: { name: "Aptos Display", sz: 16, bold: true, color: { rgb: "FFFFFF" } }, fill: { fgColor: { rgb: "087F79" } }, alignment: { vertical: "center" } };
      const subtitleStyle = { font: { name: "Aptos", sz: 10, color: { rgb: "526B68" }, italic: true } };
      const headerStyle = { font: { name: "Aptos", sz: 10, bold: true, color: { rgb: "FFFFFF" } }, fill: { fgColor: { rgb: "146F6B" } }, alignment: { horizontal: "center", vertical: "center", wrapText: true }, border: { bottom: { style: "medium", color: { rgb: "0B5753" } } } };
      const textStyle = { font: { name: "Aptos", sz: 10, color: { rgb: "263F3D" } }, alignment: { vertical: "center" } };
      const numberStyle = { ...textStyle, numFmt: '#,##0;[Red]-#,##0;-' };
      const currencyStyle = { ...textStyle, numFmt: '"Rp" #,##0;[Red]-"Rp" #,##0;-' };
      const usdStyle = { ...textStyle, numFmt: '"$" #,##0.00;[Red]-"$" #,##0.00;-' };
      const border = { top: { style: "thin", color: { rgb: "DCE9E7" } }, bottom: { style: "thin", color: { rgb: "DCE9E7" } } };
      const makeReportSheet = (name: string, title: string, subtitle: string, headers: string[], rows: (string | number)[][], widths: number[], formats: Record<number, unknown>, summary?: (string | number)[][]) => {
        const aoa: (string | number)[][] = [[title], [subtitle], [], headers, ...rows];
        if (summary?.length) aoa.push([], ...summary);
        const ws = XLSX.utils.aoa_to_sheet(aoa);
        const lastCol = headers.length - 1;
        ws["!merges"] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: lastCol } }, { s: { r: 1, c: 0 }, e: { r: 1, c: lastCol } }];
        ws["!cols"] = widths.map(wch => ({ wch }));
        ws["!rows"] = [{ hpt: 30 }, { hpt: 22 }, { hpt: 8 }, { hpt: 26 }];
        const range = XLSX.utils.decode_range(ws["!ref"] || "A1");
        for (let R = 0; R <= range.e.r; R++) for (let C = 0; C <= range.e.c; C++) {
          const cell = ws[XLSX.utils.encode_cell({ r: R, c: C })];
          if (!cell) continue;
          if (R === 0) cell.s = titleStyle;
          else if (R === 1) cell.s = subtitleStyle;
          else if (R === 3) cell.s = headerStyle;
          else if (R >= 4 && R < 4 + rows.length) {
            cell.s = { ...(formats[C] as object || textStyle), border, fill: { fgColor: { rgb: (R - 4) % 2 ? "F2F8F7" : "FFFFFF" } } };
          } else if (R >= 4 + rows.length && cell.v !== undefined) cell.s = { ...textStyle, font: { ...textStyle.font, bold: true } };
        }
        ws["!autofilter"] = { ref: XLSX.utils.encode_range({ s: { r: 3, c: 0 }, e: { r: 3 + rows.length, c: lastCol } }) };
        XLSX.utils.book_append_sheet(wb, ws, name);
      };
      if (mode === "all") {
        const incomeRows = data.incomes.map(x => [x.date, x.source, Number(x.usd), Number(x.rate), Number(x.amount_idr)]);
        makeReportSheet("Pendapatan", "LAPORAN PENDAPATAN TIM", "Rekap pendapatan • Diekspor " + new Date().toLocaleString("id-ID"), ["Tanggal", "Sumber Pendapatan", "USD", "Kurs (Rp)", "Total (Rp)"], incomeRows, [15, 28, 16, 18, 20], { 2: usdStyle, 3: currencyStyle, 4: currencyStyle }, [["TOTAL", "", incomeUsd, "", incomeIdr]]);
      }
      const movementRows = [...sortedMoves].reverse().map(x => [x.date, x.description, x.type === "in" ? "Uang masuk" : "Uang keluar", x.type === "in" ? Number(x.amount) : 0, x.type === "out" ? Number(x.amount) : 0, balances.get(x.id) || 0]);
      makeReportSheet("Mutasi Keuangan", "LAPORAN MUTASI KEUANGAN", "Saldo awal: " + money(data.opening) + " • Diekspor " + new Date().toLocaleString("id-ID"), ["Tanggal", "Keterangan", "Jenis", "Uang Masuk (Rp)", "Uang Keluar (Rp)", "Saldo (Rp)"], movementRows, [15, 34, 17, 21, 21, 21], { 3: currencyStyle, 4: currencyStyle, 5: currencyStyle }, [["TOTAL", "", "", credits, debits, balance]]);
      XLSX.writeFile(wb, `Keuangan-Tim-${mode === "movements" ? "Mutasi-" : ""}${today()}.xlsx`, { compression: true });
      setNotice("Laporan Excel berhasil dibuat.");
    } catch (error) {
      setNotice("Gagal membuat Excel: " + (error instanceof Error ? error.message : "Kesalahan tidak diketahui"));
    }
  }

  async function saveOpening() {
    const opening = Number(openingInput || 0);
    if (supabase) {
      const result = await supabase.from("team_settings").upsert({ id: 1, opening_balance: opening });
      if (result.error) { setNotice(result.error.message); return; }
    }
    setData(d => ({ ...d, opening })); setNotice("Saldo awal diperbarui.");
  }
  const incomeUsd = data.incomes.reduce((s, x) => s + Number(x.usd), 0);
  const incomeIdr = data.incomes.reduce((s, x) => s + Number(x.amount_idr), 0);
  const credits = data.movements.filter(x => x.type === "in").reduce((s, x) => s + Number(x.amount), 0);
  const debits = data.movements.filter(x => x.type === "out").reduce((s, x) => s + Number(x.amount), 0);
  const balance = data.opening + credits - debits;
  const sortedMoves = [...data.movements].sort((a,b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  const balances = new Map<string, number>();
  let running = data.opening;
  sortedMoves.forEach(x => { running += x.type === "in" ? Number(x.amount) : -Number(x.amount); balances.set(x.id, running); });

  function editIncome(x: Income) { setEditingIncome(x.id); setIncomeForm({ date: x.date, source: x.source, usd: String(x.usd), rate: String(x.rate) }); setNotice("Mode edit pendapatan: " + x.source); document.querySelector(".income-form")?.scrollIntoView({ behavior: "smooth", block: "center" }); }
  function editMove(x: Movement) { setEditingMove(x.id); setMoveForm({ date: x.date, description: x.description, type: x.type, amount: String(x.amount) }); setNotice("Mode edit mutasi: " + x.description); document.querySelector(".movement-form")?.scrollIntoView({ behavior: "smooth", block: "center" }); }

  if (!ready) return <main className="loading">Memuat keuangan tim...</main>;
  return <main className="app-shell">
    <aside className="sidebar">
      <div className="brand"><span className="brand-mark"><Sparkles size={18}/></span><span>Keuangan<span className="brand-light">Tim</span></span></div>
      <p className="side-caption">MENU UTAMA</p>
      <a className="nav-link active" href="#dashboard"><LayoutDashboard size={17}/>Dashboard</a>
      <a className="nav-link" href="#income"><Wallet size={17}/>Pendapatan</a>
      <a className="nav-link" href="#movements"><ArrowLeftRight size={17}/>Mutasi Keuangan</a>
      <div className="sidebar-bottom"><span className="online-dot"></span><span>{supabase ? "Database terhubung" : "Mode lokal"}</span></div>
    </aside>
    <div className="workspace" id="dashboard">
    <header className="topbar"><div><p className="eyebrow">TEAM FINANCE OVERVIEW</p><h1>Dashboard Keuangan</h1><p className="subtitle">Pantau pendapatan dan pergerakan saldo tim.</p></div><div className="top-actions"><button type="button" className="export-button" onClick={() => exportExcel("all")}><Download size={16}/>Export Excel</button><div className="status">{supabase ? "● Database terhubung" : "● Mode lokal"}</div></div></header>
    {notice && <div className="notice" onClick={() => setNotice("")}>{notice} <span>×</span></div>}
    <section className="section" id="income">
      <div className="section-heading"><div><span className="number">01</span><h2>Rekap Pendapatan</h2></div><span className="hint">USD dikonversi ke Rupiah per transaksi</span></div>
      <div className="stats">
        <article className="stat"><span>Total pendapatan USD</span><strong>{usd(incomeUsd)}</strong></article>
        <article className="stat"><span>Total pendapatan Rupiah</span><strong>{money(incomeIdr)}</strong></article>
      </div>
      <form className="form income-form" onSubmit={saveIncome}>
        <label>Tanggal<input type="date" value={incomeForm.date} onChange={e=>setIncomeForm({...incomeForm,date:e.target.value})} required /></label>
        <label>Sumber pendapatan<input placeholder="Contoh: Panda" value={incomeForm.source} onChange={e=>setIncomeForm({...incomeForm,source:e.target.value})} required /></label>
        <label>USD<input type="number" min="0.01" step="0.01" placeholder="0.00" value={incomeForm.usd} onChange={e=>setIncomeForm({...incomeForm,usd:e.target.value})} required /></label>
        <label>Kurs (Rp)<input type="number" min="1" step="1" placeholder="17500" value={incomeForm.rate} onChange={e=>setIncomeForm({...incomeForm,rate:e.target.value})} required /></label>
        <div className="form-action"><span>Hasil: <b>{money(Number(incomeForm.usd || 0) * Number(incomeForm.rate || 0))}</b></span><button className="primary"><Plus size={16}/>{editingIncome ? "Simpan perubahan" : "Tambah pendapatan"}</button></div>
      </form>
      <div className="table-wrap"><table><thead><tr><th>Tanggal</th><th>Sumber</th><th>USD</th><th>Kurs</th><th>Rupiah</th><th></th></tr></thead><tbody>
        {data.incomes.length ? data.incomes.map(x=><tr key={x.id}><td>{x.date}</td><td className="strong">{x.source}</td><td>{usd(Number(x.usd))}</td><td>{money(Number(x.rate))}</td><td className="strong">{money(Number(x.amount_idr))}</td><td className="actions"><button type="button" aria-label="Edit pendapatan" onClick={()=>editIncome(x)}><Pencil size={15}/></button><button type="button" aria-label="Hapus pendapatan" onClick={()=>deleteRow("income",x.id)}><Trash2 size={15}/></button></td></tr>) : <tr><td colSpan={6} className="empty">Belum ada pendapatan.</td></tr>}
      </tbody></table></div>
    </section>
    <section className="section" id="movements">
      <div className="section-heading"><div><span className="number">02</span><h2>Mutasi Keuangan</h2></div><div className="section-tools"><span className="hint">Catatan uang masuk dan keluar</span><button type="button" className="export-button" onClick={() => exportExcel("movements")}><Download size={16}/>Export Mutasi</button></div></div>
      <div className="stats four">
        <article className="stat"><span>Saldo awal</span><strong>{money(data.opening)}</strong></article>
        <article className="stat"><span>Uang masuk</span><strong className="positive">{money(credits)}</strong></article>
        <article className="stat"><span>Uang keluar</span><strong className="negative">{money(debits)}</strong></article>
        <article className="stat dark"><span>Saldo sekarang</span><strong>{money(balance)}</strong></article>
      </div>
      <div className="opening"><label>Atur saldo awal <input type="number" min="0" value={openingInput} onChange={e=>setOpeningInput(e.target.value)} /></label><button className="secondary" onClick={saveOpening}>Simpan saldo awal</button></div>
      <form className="form movement-form" onSubmit={saveMovement}>
        <label>Tanggal<input type="date" value={moveForm.date} onChange={e=>setMoveForm({...moveForm,date:e.target.value})} required /></label>
        <label>Keterangan<input placeholder="Contoh: Pendapatan / Operasional" value={moveForm.description} onChange={e=>setMoveForm({...moveForm,description:e.target.value})} required /></label>
        <label>Jenis<select value={moveForm.type} onChange={e=>setMoveForm({...moveForm,type:e.target.value as "in" | "out"})}><option value="in">Uang masuk</option><option value="out">Uang keluar</option></select></label>
        <label>Nominal (Rp)<input type="number" min="1" step="1" placeholder="0" value={moveForm.amount} onChange={e=>setMoveForm({...moveForm,amount:e.target.value})} required /></label>
        <div className="form-action"><span>{moveForm.type === "in" ? <ArrowDownLeft size={15}/> : <ArrowUpRight size={15}/>} {moveForm.type === "in" ? "Kredit" : "Debit"}</span><button className="primary"><Plus size={16}/>{editingMove ? "Simpan perubahan" : "Tambah mutasi"}</button></div>
      </form>
      <div className="table-wrap"><table><thead><tr><th>Tanggal</th><th>Keterangan</th><th>Debit</th><th>Kredit</th><th>Saldo berjalan</th><th></th></tr></thead><tbody>
        {sortedMoves.length ? [...sortedMoves].reverse().map(x=><tr key={x.id}><td>{x.date}</td><td className="strong">{x.description}</td><td className="negative">{x.type==="out" ? money(x.amount) : "—"}</td><td className="positive">{x.type==="in" ? money(x.amount) : "—"}</td><td className="strong">{money(balances.get(x.id) || 0)}</td><td className="actions"><button type="button" aria-label="Edit mutasi" onClick={()=>editMove(x)}><Pencil size={15}/></button><button type="button" aria-label="Hapus mutasi" onClick={()=>deleteRow("movement",x.id)}><Trash2 size={15}/></button></td></tr>) : <tr><td colSpan={6} className="empty">Belum ada mutasi keuangan.</td></tr>}
      </tbody></table></div>
    </section>
    <footer>Keuangan Tim · {supabase ? "Data tersimpan di Supabase" : "Data tersimpan di browser ini"}</footer>
    </div>
  </main>;
}