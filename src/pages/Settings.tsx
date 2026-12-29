import { useState } from "react";
import { useServices } from "../app/services";
import BackupSection from "../components/settings/BackupSection";
import InstallSection from "../components/settings/InstallSection";
import DangerSection from "../components/settings/DangerSection";
import KeySection from "../components/settings/KeySection";
import ModelSection from "../components/settings/ModelSection";
import ProfileSection from "../components/settings/ProfileSection";
import { useLive } from "../lib/useLive";

export default function Settings() {
  const { ledger } = useServices();
  const profile = useLive(() => ledger.getProfile(), [ledger]).value;
  const [keyChanges, setKeyChanges] = useState(0); // lets the model section refresh when the key changes

  return (
    <div className="space-y-4">
      <h2 className="text-lg font-semibold">Settings</h2>
      {profile && <ProfileSection profile={profile} />}
      <KeySection onChanged={() => setKeyChanges((n) => n + 1)} />
      <ModelSection refreshKey={keyChanges} />
      <BackupSection />
      <InstallSection />
      <DangerSection />
    </div>
  );
}
