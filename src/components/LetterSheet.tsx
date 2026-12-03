'use client';
import { useMemo, useState } from 'react';
import filterConfig from '@/config/filter.json';
import letters from '@/config/letters.json';
import { FILTER_MESSAGES, createFilter } from '@/game/rules/filter';
import bakery from '@/config/bakery.json';
import PixelIcon, { type IconName } from './PixelIcon';
import s from './ui.module.css';

export interface LetterInput {
  senderName: string;
  content: string;
  anonymous: boolean;
  decoration: string;
  kind: string | null;
  /** A bread from your oven to tuck in (bakery event). */
  bread?: string | null;
}

export type LetterResult =
  | { ok: true; reward: number; masked: boolean; bread?: string; arrived?: { slug: string; name: string; ownerNickname?: string } }
  | { ok: false; message: string };

interface Props {
  villageName: string;
  /** Letter to a stranger: contact details are blocked and the village is chosen by the server. */
  toStranger?: boolean;
  defaultName: string;
  /** Signed in with a village of their own: letters earn snowflakes. */
  earnsReward: boolean;
  onSend(l: LetterInput): Promise<LetterResult>;
  onClose(): void;
  onShare(): void;
  myVillageHref: string;
  myVillageLabel: string;
  /** Bread you baked, by kind (shown as "빵 함께 보내기"). */
  oven?: Record<string, number>;
}

const check = createFilter(filterConfig);
const LIMITS = letters.limits;

export default function LetterSheet(p: Props) {
  const [name, setName] = useState(p.defaultName);
  const [anonymous, setAnonymous] = useState(false);
  const [kind, setKind] = useState<string | null>(null);
  const [content, setContent] = useState('');
  const [decoration, setDecoration] = useState(letters.decorations[0].key);
  const [bread, setBread] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ reward: number; masked: boolean; bread?: string; arrived?: { slug: string; name: string; ownerNickname?: string } } | null>(null);

  const verdict = useMemo(() => check(`${name}\n${content}`, { blockContact: p.toStranger }).verdict, [name, content, p.toStranger]);
  const warning = verdict === 'ok' ? null : FILTER_MESSAGES[verdict];
  const blocked = verdict === 'reject' || verdict === 'contact';
  const canSend = name.trim().length > 0 && content.trim().length > 0 && !blocked && !sending;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSend) return;
    setSending(true);
    setError(null);
    const r = await p.onSend({ senderName: name.trim(), content: content.trim(), anonymous, decoration, kind, bread });
    setSending(false);
    if (r.ok) setDone({ reward: r.reward, masked: r.masked, arrived: r.arrived, bread: r.bread });
    else setError(r.message);
  };

  if (done) {
    return (
      <div className={`${s.panel} ${s.sheet}`} role="dialog" aria-label="편지 보내기 완료">
        <div className={s.doneBox}>
          <PixelIcon name={decoration as IconName} size={4} />
          <p className={s.doneTitle}>
            {done.arrived ? `${done.arrived.name}에 도착했어요!` : '당신의 따뜻한 마음이 작은 마을에 도착했어요.'}
          </p>
          <p className={s.hint}>
            {done.arrived ? `${done.arrived.ownerNickname ? `${done.arrived.ownerNickname}의 ` : ''}마을` : p.villageName}의 소원 트리에 장식이 하나 걸렸어요. 편지는 크리스마스에 열려요.
            {done.masked ? ' 거친 말은 ♡♡로 바꿔서 보냈어요.' : ''}
          </p>
          {done.bread && (
            <p className={s.reward}>
              <PixelIcon name={done.bread as IconName} /> {bakery.types.find((t) => t.key === done.bread)?.name ?? '빵'}도 함께 보냈어요!
            </p>
          )}
          {done.reward > 0 ? (
            <p className={s.reward}><PixelIcon name="snowflake" /> 눈송이 {done.reward}개를 받았어요!</p>
          ) : !p.earnsReward ? (
            <p className={s.hint}>내 마을을 만들면, 편지를 보낼 때마다 꾸미기에 쓰는 눈송이를 받아요.</p>
          ) : null}
        </div>
        <div className={s.stack}>
          {done.arrived && (
            <a className={s.button} href={`/v/${done.arrived.slug}`}>그 마을 구경하기</a>
          )}
          <a className={`${s.button} ${s.primary}`} href={p.myVillageHref}>
            <PixelIcon name="house" /> {p.myVillageLabel}
          </a>
          <div className={s.bar2}>
            {done.arrived ? (
              <button className={s.button} onClick={() => { setDone(null); setContent(''); }}>한 통 더 보내기</button>
            ) : (
              <button className={s.button} onClick={p.onShare}><PixelIcon name="share" /> 마을 공유</button>
            )}
            <button className={s.button} onClick={p.onClose}>닫기</button>
          </div>
          {!p.toStranger && <a className={s.textLink} href="/letter">모르는 누군가에게도 마음 보내기</a>}
        </div>
      </div>
    );
  }

  return (
    <form className={`${s.panel} ${s.sheet} ${s.tall}`} onSubmit={submit} aria-label="마음 남기기">
      <div className={s.sheetHead}>
        <span className={s.sheetTitle}>{p.toStranger ? '모르는 누군가에게 마음 보내기' : `${p.villageName}에 마음 남기기`}</span>
        <button type="button" className={`${s.button} ${s.small}`} onClick={p.onClose}>닫기</button>
      </div>

      <div className={s.scrollArea}>
        {p.toStranger && (
          <p className={s.hint}>
            편지를 받을 마을은 무작위로 정해져요. 편지를 적게 받은 마을에 더 자주 가요. 모르는 사람에게 가는 편지라서 연락처, 아이디, 링크는 적을 수 없어요.
          </p>
        )}
        <label className={s.field} htmlFor="letter-name">
          <span className={s.label}>보내는 사람</span>
          <input
            id="letter-name"
            className={s.input}
            value={name}
            maxLength={LIMITS.nickname}
            onChange={(e) => setName(e.target.value)}
            placeholder="닉네임"
            autoComplete="nickname"
          />
        </label>
        <div className={s.toggle}>
          <span>익명으로 보내기 <span className={s.hint}>(마을 주인에게 이름을 숨겨요)</span></span>
          <button type="button" className={s.switch} role="switch" aria-checked={anonymous} onClick={() => setAnonymous(!anonymous)}>
            {anonymous ? '켬' : '끔'}
          </button>
        </div>

        <div className={s.field}>
          <span className={s.label}>어떤 마음인가요? <span className={s.hint}>(선택)</span></span>
          <div className={s.chips}>
            {letters.kinds.map((k) => (
              <button type="button" key={k} className={s.chipButton} aria-pressed={kind === k} onClick={() => setKind(kind === k ? null : k)}>
                {k}
              </button>
            ))}
          </div>
        </div>

        <label className={s.field} htmlFor="letter-content">
          <span className={s.label}>
            편지 <span className={s.hint}>{content.length}/{LIMITS.content}</span>
          </span>
          <textarea
            id="letter-content"
            className={s.textarea}
            value={content}
            maxLength={LIMITS.content}
            rows={5}
            onChange={(e) => setContent(e.target.value)}
            placeholder="크리스마스에 열어볼 마음을 적어 주세요."
          />
        </label>

        <div className={s.field}>
          <span className={s.label}>함께 걸어둘 장식</span>
          <div className={s.decorations}>
            {letters.decorations.map((d) => (
              <button
                type="button"
                key={d.key}
                className={s.decoration}
                aria-pressed={decoration === d.key}
                aria-label={d.name}
                title={d.name}
                onClick={() => setDecoration(d.key)}
              >
                <PixelIcon name={d.key as IconName} size={3} />
              </button>
            ))}
          </div>
        </div>

        {p.oven && (
          <div className={s.field}>
            <span className={s.label}>빵 함께 보내기 <span className={s.hint}>빵집에서 구운 빵을 하나 넣을 수 있어요</span></span>
            <div className={s.chips}>
              <button type="button" className={s.chipButton} aria-pressed={bread === null} onClick={() => setBread(null)}>안 넣기</button>
              {bakery.types.map((t) => (
                <button type="button" key={t.key} className={s.chipButton} aria-pressed={bread === t.key}
                  disabled={!p.oven?.[t.key]} onClick={() => setBread(t.key)}>
                  <PixelIcon name={t.key as IconName} size={1} /> {t.name} {p.oven?.[t.key] ?? 0}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {(warning || error) && <p className={blocked || error ? s.error : s.hint}>{error ?? warning}</p>}
      <button type="submit" className={`${s.button} ${s.primary}`} disabled={!canSend}>
        <PixelIcon name="letter" /> {sending ? '보내는 중…' : '마음 보내기'}
      </button>
    </form>
  );
}
