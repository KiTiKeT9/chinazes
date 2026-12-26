import React, { useEffect, useState } from 'react';
import { providerCatalog } from './providerCatalog.js';
import { useLocalServer } from './LocalServer.jsx';
import ModelPicker from './ModelPicker.jsx';

const categories = { simple: 'Разговор', reasoning: 'Код и анализ', vision: 'Изображения' };
function Rule({ type, rule, providers, change }) {
  const info = providers[rule.provider];
  const control = useLocalServer(info?.local ? rule.provider : null);
  return (
    <section className="as-source">
      <strong>{categories[type]}</strong>
      <select
        aria-label={categories[type]}
        value={rule.provider || ''}
        onChange={(e) => {
          const provider = e.target.value;
          change({
            provider: provider || null,
            model: providers[provider]?.local ? null : providers[provider]?.defaultModel || null,
            apiKey: '',
          });
        }}
      >
        <option value="">Основная модель</option>
        {Object.entries(providers).map(([id, v]) => (
          <option key={id} value={id}>
            {v.label}
          </option>
        ))}
      </select>
      {info && (
        <ModelPicker
          key={rule.provider}
          info={info}
          control={control}
          autoSelect={false}
          model={rule.model}
          onChange={(model) => change({ model })}
        />
      )}
      {rule.hasKey ? (
        info?.hasKey ? (
          <button
            className="ai-chip"
            onClick={() => {
              if (
                window.confirm('Удалить отдельный ключ этого правила и использовать общий ключ подключения?')
              )
                change({ apiKey: '' });
            }}
          >
            Заменить прежний ключ общим
          </button>
        ) : (
          <p>У правила свой ключ. Чтобы заменить его общим, сначала сохрани ключ подключения.</p>
        )
      ) : (
        info && !info.local && !info.hasKey && <p>Для этого правила добавь ключ в подключениях.</p>
      )}
    </section>
  );
}

export default function ModelConnections({ back }) {
  const ai = window.chinazes.ai;
  const [providers, catalog] = useState({});
  const [base, setBase] = useState({});
  const [choice, select] = useState({});
  const [key, secret] = useState('');
  const [message, say] = useState('');
  const [routing, rules] = useState({});
  const [busy, lock] = useState(false);
  const { provider, model } = choice;
  const info = providers[provider];
  const control = useLocalServer(info?.local ? provider : null);
  useEffect(() => {
    Promise.all([providerCatalog(), ai.getConfig(), ai.getRouting()])
      .then(([list, cfg, r]) => {
        catalog(list);
        setBase(cfg);
        select(cfg);
        rules(r);
      })
      .catch(() => say('Не удалось загрузить подключения.'));
  }, []);
  async function run(task) {
    lock(true);
    say('');
    try {
      await task();
    } catch (e) {
      say(e.message);
    } finally {
      lock(false);
    }
  }
  async function update(primary, remove = false) {
    if (remove && !window.confirm('Удалить ключ ' + info.label + ' для всех профилей?')) return;
    if (primary) {
      const cfg = await ai.setConfig({ provider, model, ...(key && { apiKey: key }) });
      setBase(cfg);
    } else await ai.setConnection(provider, remove ? '' : key);
    catalog(await providerCatalog());
    secret('');
    say(remove ? 'Ключ удалён.' : 'Сохранено.');
  }
  return (
    <section className="as-manager connections">
      <div className="as-tools">
        <button className="ai-chip" onClick={back}>
          ← Ассистенты
        </button>
        <h3>Подключения</h3>
      </div>
      {message && (
        <small role="status" className="ai-test-msg">
          {message}
        </small>
      )}
      {info && (
        <fieldset disabled={busy} className="as-form">
          <p>
            По умолчанию · {providers[base.provider]?.label} ·{' '}
            {base.model || providers[base.provider]?.defaultModel}
          </p>
          <select
            aria-label="Подключение"
            value={provider}
            onChange={(e) => {
              const id = e.target.value;
              secret('');
              say('');
              select({ provider: id, model: providers[id].selectedModel || (providers[id].local ? '' : providers[id].defaultModel) });
            }}
          >
            {Object.entries(providers).map(([id, p]) => (
              <option key={id} value={id}>
                {p.label}
                {p.hasKey ? ' · ключ сохранён' : ''}
              </option>
            ))}
          </select>
          {!info.local && (
            <>
              <input
                className="input input--dark"
                type="password"
                autoComplete="off"
                value={key}
                onChange={(e) => secret(e.target.value.trim())}
                placeholder={info.hasKey ? 'Вставь новый ключ для замены' : 'API-ключ или токен'}
              />
              <div className="as-tools">
                <button className="ai-chip" disabled={!key} onClick={() => run(() => update(false))}>
                  Сохранить ключ
                </button>
                {info.hasKey && (
                  <button className="ai-chip" onClick={() => run(() => update(false, true))}>
                    Удалить ключ
                  </button>
                )}
              </div>
            </>
          )}
          <ModelPicker
            key={provider}
            info={info}
            control={control}
            model={model}
            onChange={(model) => select({ provider, model })}
          />
          <div className="as-tools ai-test-row">
            <button
              className="ai-chip"
              disabled={info.local ? !control.local?.models?.includes(model) || !!control.local.busy : !key && !info.hasKey}
              onClick={() =>
                run(async () => {
                  const result = await ai.chat({
                    provider,
                    model,
                    apiKey: key,
                    messages: [{ role: 'user', content: 'Say "ok" in one word.' }],
                  });
                  if (!result.reply?.trim()) throw Error('Пустой ответ модели.');
                  say('✓ ' + result.reply.slice(0, 80));
                })
              }
            >
              Проверить подключение
            </button>
            <button className="ai-chip ai-chip--accent" disabled={info.local && !control.local?.models?.includes(model)} onClick={() => run(() => update(true))}>
              Сделать основной
            </button>
          </div>
          <p>
            Общая модель и правила действуют только для профилей без закреплённой модели и функций приложения.
          </p>
          <label className="as-toggle">
            <input
              type="checkbox"
              checked={!!routing.enabled}
              onChange={(e) => run(async () => rules(await ai.setRouting({ enabled: e.target.checked })))}
            />
            Правила выбора модели
          </label>
          {routing.enabled &&
            Object.keys(categories).map((type) => (
              <Rule
                key={type}
                type={type}
                rule={routing.rules?.[type] || {}}
                providers={providers}
                change={(patch) => run(async () => rules(await ai.setRouting({ rules: { [type]: patch } })))}
              />
            ))}
        </fieldset>
      )}
    </section>
  );
}
