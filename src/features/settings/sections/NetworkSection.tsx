import { useAppStore } from "../../../store";
import { Segmented, Slider } from "../../../ui";
import { SettingsRow } from "../SettingsRow";
import {
  CONCURRENCY_MAX,
  CONCURRENCY_MIN,
  type SettingsDraft,
  type SettingsErrors,
  type UpdateDraft,
} from "../settingsDraft";
import styles from "../Settings.module.css";

interface NetworkSectionProps {
  draft: SettingsDraft;
  update: UpdateDraft;
  errors: SettingsErrors;
}

export function NetworkSection({ draft, update, errors }: NetworkSectionProps) {
  const toast = useAppStore((state) => state.toast);

  return (
    <>
      <SettingsRow
        label="下载源"
        description="游戏核心、运行库与资源文件从 Mojang 下载。官方源失败时会自动回退到 BMCLAPI 镜像。"
        control={
          <Segmented
            value={draft.downloadSource === "bmclapi" ? "bmclapi" : "official"}
            onChange={(value) => update("downloadSource", value)}
            options={[
              { value: "official", label: "Mojang 官方" },
              { value: "bmclapi", label: "BMCLAPI 镜像" },
            ]}
            ariaLabel="游戏下载源"
          />
        }
      />

      <SettingsRow
        label="社区来源"
        description="模组、资源包与光影的搜索和版本元数据来源。MCIM 镜像代理 Modrinth 的元数据，文件仍从原站点下载。"
        control={
          <Segmented
            value={draft.communitySource === "mcim" ? "mcim" : "official"}
            onChange={(value) => {
              update("communitySource", value);
              toast(
                "info",
                value === "mcim" ? "已切换到 MCIM 镜像" : "已切换到 Modrinth 官方",
                "保存设置后，资源搜索会使用新的来源",
              );
            }}
            options={[
              { value: "official", label: "Modrinth" },
              { value: "mcim", label: "MCIM 镜像" },
            ]}
            ariaLabel="社区资源来源"
          />
        }
      />

      <SettingsRow
        label="下载并发"
        description="同时进行的文件下载数量。网络不稳定时调低到 8 可以减少失败与重试。"
        error={errors.downloadConcurrency}
        control={
          <span className={styles.controlSlider}>
            <Slider
              min={CONCURRENCY_MIN}
              max={CONCURRENCY_MAX}
              step={1}
              value={draft.downloadConcurrency}
              onChange={(value) => update("downloadConcurrency", Math.round(value))}
              label="下载并发数量"
              format={(value) => `${value} 线程`}
            />
          </span>
        }
      />
    </>
  );
}
