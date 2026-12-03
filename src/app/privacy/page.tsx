import type { Metadata } from 'next';
import site from '@/config/site.json';
import s from './privacy.module.css';

export const metadata: Metadata = { title: '개인정보 처리방침 | 소복소복' };


export default function PrivacyPage() {
  return (
    <main className={s.page}>
      <article className={s.doc}>
        <a className={s.back} href="/">← 소복소복으로 돌아가기</a>
        <h1>개인정보 처리방침</h1>
        <p className={s.meta}>시행일: {site.policyEffectiveDate}</p>
        <p>
          {site.serviceName}(이하 &lsquo;서비스&rsquo;)는 크리스마스 편지를 주고받는 데 꼭 필요한 정보만 받고, 받은 정보는 아래에 적은
          목적으로만 씁니다.
        </p>

        <h2>1. 받는 정보</h2>
        <table className={s.table}>
          <thead>
            <tr><th>언제</th><th>항목</th><th>필수 여부</th></tr>
          </thead>
          <tbody>
            <tr>
              <td>카카오 로그인 (마을 주인)</td>
              <td>카카오 회원 식별값, 닉네임, 프로필 사진 주소, 카카오계정 이메일</td>
              <td>식별값·닉네임 필수, 프로필 사진·이메일 선택</td>
            </tr>
            <tr>
              <td>마을 만들기</td>
              <td>마을 주인 닉네임, 마을 이름</td>
              <td>필수</td>
            </tr>
            <tr>
              <td>편지 보내기 (로그인 없이도 가능)</td>
              <td>보내는 사람 닉네임, 편지 내용, 고른 장식과 편지 종류, 익명 여부</td>
              <td>닉네임·내용·장식 필수</td>
            </tr>
            <tr>
              <td>서비스 이용 중 자동으로</td>
              <td>
                접속 IP 주소를 되돌릴 수 없게 변환한 값(원래 IP는 저장하지 않음), 마을 꾸미기와 눈송이 사용 기록, 편지를 보낸 시각
              </td>
              <td>필수</td>
            </tr>
          </tbody>
        </table>

        <h2>2. 쓰는 목적</h2>
        <ul>
          <li>마을 주인 확인과 로그인 유지</li>
          <li>마을을 보여 주고, 편지를 마을 주인에게 전달</li>
          <li>편지 내용과 보낸 사람은 크리스마스(12월 25일 0시) 전까지 아무에게도 공개하지 않고, 그 뒤에는 마을 주인에게만 보여 줌</li>
          <li>도배와 악용 방지(보내는 횟수 제한), 부적절한 편지 신고 처리</li>
          <li>눈송이 보상과 꾸미기 기록 관리</li>
        </ul>
        <p>받은 정보로 광고를 보내거나 다른 회사에 팔지 않습니다.</p>

        <h2>3. 보관 기간과 파기</h2>
        <ul>
          <li>
            <b>계정을 삭제하면</b> 마을, 꾸민 물건, 받은 편지, 눈송이 기록, 카카오 로그인 정보가 바로 삭제됩니다. 마을 관리에서 언제든
            삭제할 수 있습니다.
          </li>
          <li>
            내가 다른 마을에 보낸 편지는 받은 사람의 편지이므로 받은 사람에게 남습니다. 이때 내 계정과의 연결은 끊깁니다.
          </li>
          <li>서비스 운영을 마치면 모든 정보를 지체 없이 파기하고, 그 일정은 서비스 안에서 미리 알립니다.</li>
        </ul>

        <h2>4. 처리를 맡기는 곳과 국외 이전</h2>
        <p>서비스는 직접 서버를 두지 않고 아래 회사의 서비스를 이용합니다.</p>
        <table className={s.table}>
          <thead>
            <tr><th>맡기는 곳</th><th>하는 일</th><th>위치</th></tr>
          </thead>
          <tbody>
            <tr><td>Supabase Inc.</td><td>데이터베이스, 로그인 처리</td><td>서울 리전(대한민국)에 저장, 회사 소재지 미국</td></tr>
            <tr><td>Vercel Inc.</td><td>웹사이트 제공(접속 기록이 일시적으로 남을 수 있음)</td><td>미국 등 전 세계 서버</td></tr>
            <tr><td>(주)카카오</td><td>카카오 로그인</td><td>대한민국</td></tr>
          </tbody>
        </table>
        <p>정보는 인터넷을 통해 암호화(HTTPS)되어 전송되며, 서비스를 이용하는 동안 위 목적을 위해 보관됩니다.</p>

        <h2>5. 이용자의 권리</h2>
        <ul>
          <li>마을 이름과 닉네임은 서비스 안에서 바꿀 수 있습니다.</li>
          <li>계정과 마을은 마을 관리 화면에서 직접 삭제할 수 있습니다.</li>
          <li>그 밖에 내 정보 열람, 정정, 삭제, 처리 정지를 원하면 아래 문의처로 알려 주세요. 지체 없이 처리합니다.</li>
        </ul>

        <h2>6. 쿠키와 브라우저 저장소</h2>
        <p>
          로그인을 유지하기 위해 쿠키를 쓰고, 눈 내리기·움직임 줄이기 같은 화면 설정과 체험 마을은 이 기기의 브라우저에만 저장합니다.
          브라우저 설정에서 지울 수 있으며, 지우면 다시 로그인해야 합니다.
        </p>

        <h2>7. 만 14세 미만</h2>
        <p>만 14세 미만은 마을을 만들 수 없습니다. 만 14세 미만의 정보가 수집된 것을 알게 되면 바로 삭제합니다.</p>

        <h2>8. 안전하게 지키는 방법</h2>
        <ul>
          <li>모든 통신은 HTTPS로 암호화합니다.</li>
          <li>IP 주소는 원래 값을 저장하지 않고 되돌릴 수 없는 값으로만 저장합니다.</li>
          <li>편지와 마을 정보는 외부에서 직접 읽을 수 없게 막고, 정해진 기능을 통해서만 접근하게 합니다.</li>
        </ul>

        <h2>9. 문의</h2>
        <p>
          개인정보 보호책임자: {site.operatorName}
          <br />
          문의: {site.contactEmail
            ? <a href={`mailto:${site.contactEmail}`}>{site.contactEmail}</a>
            : '문의 이메일 준비 중'}
        </p>

        <h2>10. 바뀌는 경우</h2>
        <p>이 방침이 바뀌면 시행 7일 전부터 서비스 안에서 알립니다.</p>
      </article>
    </main>
  );
}
