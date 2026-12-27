import { getTaxEnabled, setTaxEnabledStatement } from '../repositories/settings-repository';
import { saveKeys } from '../save/save-keys';
import { queryKeys } from './query-keys';
import { useSettingRead, useSettingWrite } from './setting-hooks';

/** The Tax switch: off until the person turns it on. */
export const useTaxEnabled = () => useSettingRead(queryKeys.taxEnabled, getTaxEnabled);

export const useSetTaxEnabled = () =>
  useSettingWrite(saveKeys.taxEnabled, setTaxEnabledStatement, queryKeys.taxEnabled);
