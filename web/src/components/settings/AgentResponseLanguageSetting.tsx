import { SelectDropdown } from '../common/SelectDropdown';
import { useAppStore } from '../../store/useAppStore';
import { useI18n } from '../../store/useI18n';

export function AgentResponseLanguageSetting() {
  const t = useI18n();
  const language = useAppStore((state) => state.userSettings.agentResponseLanguage ?? 'fr');
  const updateUserSettings = useAppStore((state) => state.updateUserSettings);
  return (
    <div className="otv-sc-row">
      <div className="otv-sc-row-info">
        <div className="otv-sc-row-label">{t.settings.agentResponseLanguageLabel}</div>
        <div className="otv-sc-row-desc">{t.settings.agentResponseLanguageDesc}</div>
      </div>
      <SelectDropdown
        value={language}
        options={[
          { value: 'fr', label: t.settings.agentResponseLanguageFrench },
          { value: 'en', label: t.settings.agentResponseLanguageEnglish },
        ]}
        onValueChange={(value) => {
          if (value === 'fr' || value === 'en') void updateUserSettings({ agentResponseLanguage: value });
        }}
        ariaLabel={t.settings.agentResponseLanguageLabel}
        testId="agent-response-language"
        size="sm"
        style={{ minWidth: 200, maxWidth: 300 }}
      />
    </div>
  );
}
