"use client";
import { useState, useEffect, useRef } from "react";
import { months } from "./months";
import "./calendar.css";
import { almanac } from "./almanac";

const DAY = 86400000,
  lo = Date.UTC(1990, 0, 1) / DAY,
  hi = Date.UTC(2099, 11, 31) / DAY;
const can = "Giáp Ất Bính Đinh Mậu Kỷ Canh Tân Nhâm Quý".split(" "),
  chi = "Tý Sửu Dần Mão Thìn Tỵ Ngọ Mùi Thân Dậu Tuất Hợi".split(" ");
const week = [
  "Chủ nhật",
  "Thứ hai",
  "Thứ ba",
  "Thứ tư",
  "Thứ năm",
  "Thứ sáu",
  "Thứ bảy",
];
const solar: Record<string, string> = {
  "1/1": "Tết Dương lịch",
  "8/3": "Quốc tế Phụ nữ",
  "30/4": "Ngày Thống nhất",
  "1/5": "Quốc tế Lao động",
  "2/9": "Quốc khánh",
  "20/10": "Phụ nữ Việt Nam",
  "20/11": "Nhà giáo Việt Nam",
  "25/12": "Giáng sinh",
};
const festivals: Record<string, string> = {
  "1/1": "Tết Nguyên đán",
  "15/1": "Tết Nguyên tiêu",
  "3/3": "Tết Hàn thực",
  "10/3": "Giỗ Tổ Hùng Vương",
  "15/4": "Phật đản",
  "5/5": "Tết Đoan ngọ",
  "15/7": "Vu lan",
  "15/8": "Tết Trung thu",
  "23/12": "Ông Công Ông Táo",
};
const pad = (n: number) => String(n).padStart(2, "0");
const pair = (a: number, b = a) => can[a % 10] + " " + chi[b % 12];
const nowVN = () => Date.now() + 7 * 3600000;
function info(i: number) {
  let a = 0,
    b = months.length;
  while (b - a > 1) {
    const k = (a + b) >> 1;
    if (months[k][0] <= i) a = k;
    else b = k;
  }
  const [start, y, m] = months[a],
    d = i - start + 1,
    t = new Date(i * DAY),
    D = t.getUTCDate(),
    M = t.getUTCMonth() + 1,
    Y = t.getUTCFullYear(),
    w = t.getUTCDay(),
    j = i + 2440588;
  const event = [
    solar[D + "/" + M],
    festivals[d + "/" + m] ||
      (d === 1 ? "Mùng một" : d === 15 ? "Ngày rằm" : ""),
  ]
    .filter(Boolean)
    .join(" · ");
  return {
    i,
    d,
    m,
    y,
    D,
    M,
    Y,
    w,
    j,
    event,
    month: Math.abs(m) + (m < 0 ? " nhuận" : ""),
    date: D + "/" + M + "/" + Y,
  };
}
const years = Array.from({ length: 110 }, (_, i) => 1990 + i);
export default function Calendar() {
  const [clock, setClock] = useState(0),
    [chosen, choose] = useState<number | null>(null),
    [daily, setDaily] = useState(false),
    [lunar, setLunar] = useState(false);
  const sheet = useRef<HTMLDialogElement>(null);
  const dialog = useRef<HTMLDialogElement>(null),
    touch = useRef<number[] | null>(null);
  useEffect(() => {
    const tick = () => setClock(nowVN());
    tick();
    const id = setInterval(tick, 15000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", tick);
    };
  }, []);
  if (!clock) return null;
  const today = Math.floor(clock / DAY),
    i = chosen ?? today,
    x = info(i),
    z = almanac(x),
    time = new Date(clock),
    h = time.getUTCHours(),
    hour = Math.floor((h + 1) / 2) % 12;
  const first = i - x.D + 1,
    offset = (info(first).w + 6) % 7,
    length = new Date(Date.UTC(x.Y, x.M, 0)).getUTCDate();
  const grid = Array.from(
    { length: Math.ceil((offset + length) / 7) * 7 },
    (_, k) => info(first - offset + k),
  );
  const go = (n: number) => choose(Math.max(lo, Math.min(hi, n)));
  function shift(delta: number) {
    if (daily) return go(i + delta);
    const end = new Date(Date.UTC(x.Y, x.M + delta, 0)).getUTCDate();
    go(Date.UTC(x.Y, x.M - 1 + delta, Math.min(x.D, end)) / DAY);
  }
  const start = lunar
    ? months.find((r) => r[1] === x.y && r[2] === x.m)![0]
    : first;
  const options = lunar
    ? months.filter((r) => r[1] === x.y)
    : Array.from({ length: 12 }, (_, k) => [
        Date.UTC(x.Y, k, 1) / DAY,
        x.Y,
        k + 1,
      ]);
  const days = lunar
    ? months[months.findIndex((r) => r[0] === start) + 1][0] - start
    : length;
  function jump(s: number) {
    const n = Math.min(
      lunar ? x.d : x.D,
      lunar
        ? months[months.findIndex((r) => r[0] === s) + 1][0] - s
        : new Date(Date.UTC(info(s).Y, info(s).M, 0)).getUTCDate(),
    );
    go(s + n - 1);
  }
  const tet = months.find((r) => r[2] === 1 && r[0] >= today);
  const lucky = [0, 1, 3, 6, 8, 9]
    .map((k) => (k + 2 * ((x.j + 1) % 6)) % 12)
    .sort((a, b) => a - b);
  const open = (mode: boolean) => {
    setLunar(mode);
    dialog.current?.showModal();
  };
  const details = [
    ["Ngày", pair(x.j + 9, x.j + 1)],
    ["Tháng", pair(x.y * 12 + Math.abs(x.m) + 3, Math.abs(x.m) + 1)],
    ["Năm", pair(x.y + 6, x.y + 8)],
  ];
  if (i === today)
    details.unshift([
      pad(h) + ":" + pad(time.getUTCMinutes()),
      pair(2 * (x.j + 9) + hour, hour),
    ]);
  return (
    <div className="vnMoon">
      <header>
        <strong>Lịch âm</strong>
        <button onClick={() => choose(null)}>Hôm nay</button>
        <button onClick={() => open(true)}>Đổi ngày</button>
      </header>
      <nav>
        {["Ngày", "Tháng"].map((s, k) => (
          <button
            key={s}
            aria-pressed={daily === (k === 0)}
            onClick={() => setDaily(!k)}
          >
            {s}
          </button>
        ))}
      </nav>
      <div
        style={{ touchAction: "pan-y" }}
        onTouchStart={(e) => {
          const p = e.touches[0];
          touch.current = [p.clientX, p.clientY];
        }}
        onTouchEnd={(e) => {
          if (!touch.current) return;
          const [a, b] = touch.current,
            p = e.changedTouches[0],
            dx = p.clientX - a;
          touch.current = null;
          if (Math.abs(dx) > 55 && Math.abs(dx) > 2 * Math.abs(p.clientY - b))
            shift(dx < 0 ? 1 : -1);
        }}
      >
        <section>
          <div className="mv">
            <button
              aria-label="Trước"
              disabled={daily ? i === lo : first === lo}
              onClick={() => shift(-1)}
            >
              ‹
            </button>
            <button onClick={() => open(false)}>
              Tháng {x.M}, {x.Y} ⌄
            </button>
            <button
              aria-label="Sau"
              disabled={daily ? i === hi : first + length > hi}
              onClick={() => shift(1)}
            >
              ›
            </button>
          </div>
          {!daily && (
            <div className="mg">
              {["T2", "T3", "T4", "T5", "T6", "T7", "CN"].map((v) => (
                <small key={v}>{v}</small>
              ))}
              {grid.map((v) => (
                <button
                  key={v.i}
                  disabled={v.i < lo || v.i > hi}
                  aria-label={v.date + ", âm " + v.d + "/" + v.month}
                  aria-pressed={v.i === i}
                  className={
                    (v.M !== x.M ? "out " : "") + (v.i === today ? "today" : "")
                  }
                  onClick={() => go(v.i)}
                >
                  {v.D}
                  <small className={v.d === 1 || v.d === 15 ? "special" : ""}>
                    {v.d}
                    {v.d === 1 || v.D === 1
                      ? "/" + Math.abs(v.m) + (v.m < 0 ? "N" : "")
                      : ""}
                  </small>
                  {v.event && <i />}
                </button>
              ))}
            </div>
          )}
        </section>
        <article className={daily ? "large" : ""}>
          <div className="hero">
            <div>
              <small>
                {week[x.w]} · {x.Y}
              </small>
              <strong>
                {pad(x.D)}
                <span> / {pad(x.M)}</span>
              </strong>
            </div>
            <div>
              <small>Âm lịch</small>
              <b>
                {x.d} tháng {x.month}
              </b>
              <small>
                {x.y} · {pair(x.y + 6, x.y + 8)}
              </small>
            </div>
          </div>
          {x.event && <p>{x.event}</p>}
          <div className="cc">
            {details.map(([k, v]) => (
              <div key={k}>
                <small>{k}</small>
                {v}
              </div>
            ))}
          </div>
        </article>
      </div>
      <button
        className="more"
        aria-haspopup="dialog"
        onClick={() => {
          sheet.current?.showModal();
          sheet.current?.scrollTo(0, 0);
        }}
      >
        <span className={z.good ? "jade" : "slate"}>
          {z.good ? "Hoàng đạo" : "Hắc đạo"}
        </span>
        <span>Trực {z.officer}</span>
        <b>Chi tiết ›</b>
      </button>
      {z.uncertain && (
        <small className="warn">
          Kỳ Sóc sát nửa đêm. Ngày âm có thể lệch một ngày giữa các bảng lịch.
        </small>
      )}
      <dialog
        className="sheet"
        ref={sheet}
        aria-label="Chi tiết ngày"
        onClick={(e) => {
          if (
            e.target === sheet.current &&
            e.clientY < sheet.current.getBoundingClientRect().top
          )
            sheet.current.close();
        }}
      >
        <header>
          <strong>Chi tiết ngày</strong>
          <button onClick={() => sheet.current?.close()}>Xong</button>
        </header>
        <div className="inner">
          <small>
            {week[x.w]} · {x.date} · {x.d}/{x.month} âm lịch
          </small>
          <h2>
            {pair(x.j + 9, x.j + 1)}{" "}
            <span className={z.good ? "jade" : "slate"}>
              {z.good ? "Hoàng đạo" : "Hắc đạo"}
            </span>
          </h2>
          <div className="group">
            {[
              ["Thần trực nhật", z.god],
              ["Tiết khí", z.season],
              ["Thập nhị trực", "Trực " + z.officer],
              ["Nhị thập bát tú", "Sao " + z.star],
              ["Ngũ hành", z.element],
              ["Nạp âm", z.nap],
              ["Tuổi xung theo chi", z.opposite],
              ["Cung phương Tây", z.sign],
            ].map(([k, v]) => (
              <div key={k}>
                {k}
                <b>{v}</b>
              </div>
            ))}
          </div>
          <h3>Hướng xuất hành</h3>
          <div className="directions">
            {[
              ["Hỷ thần", z.joy],
              ["Tài thần", z.wealth],
            ].map(([k, v]) => (
              <div key={k}>
                <svg
                  width="30"
                  height="30"
                  viewBox="0 0 32 32"
                  aria-hidden="true"
                >
                  <circle cx="16" cy="16" r="14" fill="#e8f2ff" />
                  <g
                    transform={
                      "rotate(" +
                      45 *
                        [
                          "Bắc",
                          "Đông Bắc",
                          "Đông",
                          "Đông Nam",
                          "Nam",
                          "Tây Nam",
                          "Tây",
                          "Tây Bắc",
                        ].indexOf(v) +
                      " 16 16)"
                    }
                  >
                    <path d="M16 5L21 19L16 16L11 19Z" fill="#0967ca" />
                    <path d="M16 26L12 19L16 17L20 19Z" fill="#96b8e2" />
                  </g>
                </svg>
                <span>
                  <small>{k}</small>
                  <b>{v}</b>
                </span>
              </div>
            ))}
          </div>
          <h3>Theo Trực {z.officer}</h3>
          <div className="group tips">
            <div>
              Nên làm<b>{z.yes}</b>
            </div>
            <div>
              Kiêng<b>{z.no}</b>
            </div>
          </div>
          <small>
            Thông tin dân gian để tham khảo. Các trường phái có thể khác nhau.
          </small>
          <details>
            <summary>Nguồn và cách tính</summary>
            <small>
              Âm lịch Việt Nam theo bảng LunarDate VI 2.0.1, UTC+7. Tiết khí
              theo Astronomy Engine. Ngày giao tiết hiển thị cả hai tiết và tính
              Trực theo tiết mới.
            </small>
            <small>
              Hoàng đạo theo tháng âm và chi ngày. Xung theo sáu cặp địa chi,
              không xét bản mệnh. Hướng theo bảng Thiên Mệnh. Gợi ý theo 12 Trực
              của Thiên Tuệ, không tổng hợp sao tốt xấu. Cung phương Tây theo
              khoảng ngày thông dụng.
            </small>
          </details>
        </div>
      </dialog>
      <section>
        <strong>Giờ hoàng đạo</strong>
        <div className="hours">
          {lucky.map((k) => (
            <div key={k}>
              {chi[k]}
              <small>
                {pad((2 * k + 23) % 24)} – {pad(2 * k + 1)}h
              </small>
            </div>
          ))}
        </div>
      </section>
      {tet && tet[0] <= hi && (
        <button className="tet" onClick={() => go(tet[0])}>
          Tết {pair(tet[1] + 6, tet[1] + 8)} · {info(tet[0]).date}
          <b>
            {tet[0] === today ? "Hôm nay" : "Còn " + (tet[0] - today) + " ngày"}{" "}
            ›
          </b>
        </button>
      )}
      <footer>Giờ Việt Nam · UTC+7</footer>
      <dialog ref={dialog}>
        <strong>Đổi ngày</strong>
        <nav>
          {["Dương lịch", "Âm lịch"].map((v, k) => (
            <button
              key={k}
              aria-pressed={lunar === !!k}
              onClick={() => setLunar(!!k)}
            >
              {v}
            </button>
          ))}
        </nav>
        <div className="sel">
          <select
            aria-label="Ngày"
            value={i}
            onChange={(e) => go(+e.target.value)}
          >
            {Array.from({ length: days }, (_, k) => (
              <option
                key={k}
                disabled={start + k < lo || start + k > hi}
                value={start + k}
              >
                {k + 1}
              </option>
            ))}
          </select>
          <select
            aria-label="Tháng"
            value={start}
            onChange={(e) => jump(+e.target.value)}
          >
            {options.map(([s, , m]) => (
              <option key={s} disabled={s > hi || s + 29 < lo} value={s}>
                Th. {Math.abs(m)}
                {m < 0 ? " nhuận" : ""}
              </option>
            ))}
          </select>
          <select
            aria-label="Năm"
            value={lunar ? x.y : x.Y}
            onChange={(e) => {
              const y = +e.target.value;
              jump(
                lunar
                  ? (months.find((r) => r[1] === y && r[2] === x.m) ??
                      months.find(
                        (r) => r[1] === y && r[2] === Math.abs(x.m),
                      ))![0]
                  : Date.UTC(y, x.M - 1, 1) / DAY,
              );
            }}
          >
            {(lunar ? [1989, ...years] : years).map((y) => (
              <option key={y}>{y}</option>
            ))}
          </select>
        </div>
        <p>
          {lunar
            ? x.date + " dương lịch"
            : x.d + "/" + x.month + "/" + x.y + " âm lịch"}
        </p>
        <button className="done" onClick={() => dialog.current?.close()}>
          Xong
        </button>
      </dialog>
    </div>
  );
}
