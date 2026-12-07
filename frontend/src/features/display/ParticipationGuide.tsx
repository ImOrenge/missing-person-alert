import React from 'react';
import './participation-guide.css';

const guides = {
  flyer: {
    title: 'QR 전단지 만드는 방법',
    steps: [
      ['사건 선택', '공개 사건을 검색해 선택하세요. 게시할 수 없는 사진은 전단지에서 제외됩니다.'],
      ['형식과 QR 확인', '‘A4 인쇄용’ 또는 ‘SNS 이미지’를 선택하고 ‘QR 연결 화면 확인’으로 사건 정보를 확인하세요.'],
      ['인쇄하거나 저장', 'A4는 인쇄하거나 PDF로 저장하세요. SNS용은 PNG로 저장하세요. 공개가 끝나면 전단지를 회수하고 게시물을 내려 주세요.'],
    ],
  },
  shares: {
    title: '공유한 게시물 정리 방법',
    steps: [
      ['공개 상태 확인', '‘공개 상태 다시 확인’을 눌러 이 브라우저의 기록 중 공유를 중단해야 하는 사건을 확인하세요.'],
      ['게시한 곳에서 정리', '공유 중단 안내가 뜨면 직접 올린 글과 저장한 사진을 삭제하고 인쇄물을 회수하세요.'],
      ['정리 완료 표시', '해당 기록에서 ‘게시물 정리 완료 표시’를 누르세요. ‘기록만 삭제’를 눌러도 외부 게시물은 남습니다.'],
    ],
  },
  display: {
    title: '게시판을 TV에 띄우는 방법',
    steps: [
      ['화면 설정', '표시 지역, 화면 배치, 사진 전환 간격을 정하세요. 장기 실종자도 포함할 수 있습니다.'],
      ['재생 주소 복사', '‘재생 주소 복사’를 누르세요. 설정을 바꾸면 새 주소를 다시 복사하세요.'],
      ['TV에서 재생', '인터넷에 연결된 TV 브라우저에서 주소를 열고 ‘전체 화면’을 누르세요. 주소를 즐겨찾기에 저장하면 다시 열기 쉽습니다.'],
    ],
  },
  widget: {
    title: '홈페이지에 위젯을 넣는 방법',
    steps: [
      ['설정과 미리보기', '지역, 표시 대상, 배경을 선택하세요. ‘모바일 너비로 보기’로 작은 화면에서도 확인하세요.'],
      ['설치 코드 복사', '‘설치 코드 복사’를 누르세요. 복사가 되지 않으면 코드 전체를 선택해 직접 복사하세요.'],
      ['홈페이지에 붙여 넣기', 'HTML 편집기에 코드를 붙여 넣고 저장하세요. 홈페이지를 열어 목록이 잘리지 않는지 확인하세요.'],
    ],
  },
};

export default function ParticipationGuide({ kind }: {
  kind: keyof typeof guides;
}) {
  const { title, steps } = guides[kind];
  return (
    <details className="ma-participation-guide">
      <summary>{title}</summary>
      <ol>
        {steps.map(([heading, description], index) => (
          <li key={heading}>
            <span
              aria-hidden="true"
              className="ma-participation-guide__image"
              style={{
                backgroundImage: `url(/images/participation/steps/${kind}.webp)`,
                backgroundPosition: `${index * 50}% center`,
              }}
            />
            <div>
              <strong><span>{index + 1}단계</span> {heading}</strong>
              {description}
            </div>
          </li>
        ))}
      </ol>
    </details>
  );
}
