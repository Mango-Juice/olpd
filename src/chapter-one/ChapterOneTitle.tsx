/** What the dungeon shows before the first step: a way in, and three lines on how to play. */
export function TitleStart({ label, resumed, onBegin, onNew }: { label: string; resumed: boolean; onBegin: () => void; onNew: () => void }) {
  return (
    <div className="title-start">
      <button className="primary" onClick={onBegin}>
        {label}{" "}
        <span>→</span>
      </button>
      {resumed && (
        <button className="secondary" onClick={onNew}>
          새 도전
        </button>
      )}
    </div>
  );
}

const FIRST_GUIDE = [
  ["용사에게 한 줄을 써요.", "용사는 네 말을 그대로 믿어요."],
  ["넘어지면 한 줄을 더.", "몸은 부활해도 기억은 남아요."],
  ["쌓인 기억으로 문 너머까지.", "함께 배우며 던전을 탈출해요."],
];

export function FirstGuide() {
  return (
    <ol className="first-guide">
      {FIRST_GUIDE.map(([step, reason], index) => (
        <li key={step}>
          <b>{`0${index + 1}`}</b>
          <span>
            {step}
            <small>{reason}</small>
          </span>
        </li>
      ))}
    </ol>
  );
}
