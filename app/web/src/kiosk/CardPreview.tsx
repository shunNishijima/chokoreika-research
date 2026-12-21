// 参加カード（番号・QR・次回の日付）。シニアの「チケットを作ってほしい」という声に合わせ、次回の約束を形にする。
import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { jpDate } from "../lib/api";

export function CardPreview({ code, nextDate }: { code: string; nextDate: string | null }) {
  const [src, setSrc] = useState("");
  useEffect(() => { QRCode.toDataURL(`CHOKO:${code}`, { margin: 1, width: 240 }).then(setSrc); }, [code]);
  return (
    // スマホ（768px 未満）では QR と番号を小さくして画面の幅に収める。md: 以上は iPad 向けの大きさ
    <div className="rounded-3xl border-4 border-dashed border-ink-soft bg-white px-3 md:px-10 py-4 md:py-6 flex items-center gap-3 md:gap-8 shadow-md max-md:max-w-full">
      {src && <img src={src} alt={`番号 ${code} の QR コード`} className="w-20 h-20 md:w-40 md:h-40" />}
      <div className="text-left">
        <p className="text-base md:text-xl font-bold text-ink-soft">朝ご飯会 参加カード</p>
        <p className="text-6xl md:text-8xl font-bold tracking-widest leading-none my-2 md:my-3">{code}</p>
        <p className="text-lg md:text-2xl font-bold border-t-2 border-line pt-2">次回 {nextDate ? jpDate(nextDate) : "　　月　　日"}</p>
      </div>
    </div>
  );
}
