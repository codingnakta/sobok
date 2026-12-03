'use client';
import { useEffect, useState } from 'react';
import PixelIcon from './PixelIcon';
import s from './ui.module.css';

interface Props {
  url: string;
  villageName: string;
  makeImage: () => Promise<Blob>;
  onClose(): void;
  say(text: string): void;
}

const INVITE = '제 작은 마을에 크리스마스를 선물해주세요!';

export default function ShareSheet({ url, villageName, makeImage, onClose, say }: Props) {
  const [image, setImage] = useState<{ blob: Blob; href: string } | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let href: string | null = null;
    // let the sheet paint first, then render the image
    const t = setTimeout(() => {
      makeImage()
        .then((blob) => {
          href = URL.createObjectURL(blob);
          setImage({ blob, href });
        })
        .catch(() => setFailed(true));
    }, 50);
    return () => {
      clearTimeout(t);
      if (href) URL.revokeObjectURL(href);
    };
  }, [makeImage]);

  const file = image ? new File([image.blob], 'sobok-village.png', { type: 'image/png' }) : null;
  const canShareFile = !!file && typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] });

  const shareImage = async () => {
    if (!file) return;
    try {
      await navigator.share({ files: [file] });
    } catch {
      // cancelled
    }
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(`${INVITE} ${url}`);
      say('마을 링크를 복사했어요. 인스타 프로필이나 친구에게 붙여넣어 보세요.');
    } catch {
      say(`마을 주소: ${url}`);
    }
  };

  const shareLink = async () => {
    try {
      if (navigator.share) {
        await navigator.share({ title: villageName, text: INVITE, url });
        return;
      }
    } catch {
      return; // cancelled
    }
    await copyLink();
  };

  return (
    <div className={`${s.panel} ${s.sheet} ${s.tall}`} role="dialog" aria-label="마을 자랑하기">
      <div className={s.sheetHead}>
        <span className={s.sheetTitle}><PixelIcon name="share" /> 마을 자랑하기</span>
        <button className={`${s.button} ${s.small}`} onClick={onClose}>닫기</button>
      </div>
      <div className={s.scrollArea}>
        <div className={s.storyPreview}>
          {image ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={image.href} alt={`${villageName} 공유 이미지`} />
          ) : (
            <span className={s.hint}>{failed ? '이미지를 만들지 못했어요. 링크로 공유해 주세요.' : '공유 이미지를 만드는 중…'}</span>
          )}
        </div>
        {image && !canShareFile && (
          <p className={s.hint}>이미지를 길게 눌러 저장한 뒤 인스타 스토리에 올려 보세요.</p>
        )}
      </div>
      <div className={s.stack}>
        {image && canShareFile && (
          <button className={`${s.button} ${s.primary}`} onClick={shareImage}>
            <PixelIcon name="share" /> 이미지 공유 (인스타 스토리)
          </button>
        )}
        {image && !canShareFile && (
          <a className={`${s.button} ${s.primary}`} href={image.href} download="sobok-village.png">이미지 저장</a>
        )}
        <div className={s.bar2}>
          <button className={s.button} onClick={shareLink}>링크 보내기</button>
          <button className={s.button} onClick={copyLink}>링크 복사</button>
        </div>
      </div>
    </div>
  );
}
