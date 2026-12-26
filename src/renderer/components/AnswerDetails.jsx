import React from 'react';

const number = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1 });
const format = (value, estimate) => (estimate ? '≈' : '') + number.format(value);

export function Reasoning({ text, stats, active }) {
  if (!text) return null;
  return (
    <details className="ai-reasoning">
      <summary>
        {active ? 'Размышляет…' : 'Размышления'}
        {stats?.thoughtMs >= 100 && <span> · {format(stats.thoughtMs / 1000)} с</span>}
      </summary>
      <div>{text}</div>
    </details>
  );
}

export function AnswerStats({ stats }) {
  if (!stats) return null;
  const { input, output, rate, reasoning, limit, estimatedInput, estimatedOutput, estimatedRate } = stats;
  const used = format(input + output, estimatedInput || estimatedOutput);
  const prompt = format(input, estimatedInput);
  const generated = format(output, estimatedOutput);
  const rateText = rate > 0 ? format(rate, estimatedRate) + ' ток/с' : '';
  const title = [
    'На входе · ' + prompt + ' токенов',
    'Сгенерировано · ' + generated,
    reasoning > 0 ? 'Из них на размышления · ' + format(reasoning) : '',
    limit ? 'Размер окна · ' + format(limit) : 'Сервер не сообщил размер окна',
    estimatedInput || estimatedOutput || estimatedRate ? '≈ Приблизительное значение' : '',
  ]
    .filter(Boolean)
    .join('\n');
  return (
    <div className="ai-stats" title={title}>
      {rateText && (
        <span className="ai-stats__rate">
          <svg
            width="13"
            height="13"
            viewBox="0 0 16 16"
            aria-hidden="true"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
          >
            <path d="M2.2 12A6.5 6.5 0 1 1 13.8 12M8 9l3-4" />
            <circle cx="8" cy="9" r="1" />
          </svg>
          {rateText}
        </span>
      )}
      <span>
        Контекст {used}
        {limit ? ' / ' + format(limit) : ' ток.'}
      </span>
      <span>Ответ {generated} ток.</span>
      {reasoning > 0 && <span>Размышления {format(reasoning)} ток.</span>}
      {stats.prefill>0 && <span>Чтение {format(Math.round(stats.prefill))} ток/с</span>}
      {stats.cached!=null && input>0 && <span title={format(stats.cached)+' из '+prompt+' входных токенов использованы повторно'}>Кэш {format(stats.cached*100/input)}%</span>}
      {stats.accepted!=null && <span title="Доля принятых предложений MTP">MTP {format(stats.accepted*100)}%</span>}
      {stats.omitted>0 && <span className="strata-omitted" title="Старые сообщения остались в истории, но не вошли в этот запрос">Вне контекста · {stats.omitted} сообщ.</span>}
    </div>
  );
}
