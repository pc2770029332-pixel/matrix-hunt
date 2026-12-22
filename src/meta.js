// 轻量本地存档：只保存最佳评级/时间与“下一局初始补给”，不保存武器或外骨骼进度。
// localStorage 不可用（隐私模式、测试环境）时自动退化为空存档。

const STORAGE_KEY = 'matrix-hunt-v2-meta';

const DEFAULT_META = {
  bestGrade: '',
  bestTime: null,
  nextCrystals: 0,
  nextCores: 0,
};

export function loadMeta() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_META };
    const data = JSON.parse(raw);
    return {
      ...DEFAULT_META,
      ...data,
      nextCrystals: Number(data.nextCrystals) || 0,
      nextCores: Number(data.nextCores) || 0,
      bestTime: typeof data.bestTime === 'number' ? data.bestTime : null,
      bestGrade: typeof data.bestGrade === 'string' ? data.bestGrade : '',
    };
  } catch {
    return { ...DEFAULT_META };
  }
}

export function saveMeta(meta) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(meta));
  } catch {
    // 忽略存储限制
  }
}

export function clearMeta() {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // 忽略
  }
}

export function gradeRank(grade) {
  return { S: 4, A: 3, B: 2, C: 1 }[grade] || 0;
}

export function isBetterGrade(newGrade, oldGrade) {
  return gradeRank(newGrade) > gradeRank(oldGrade);
}
