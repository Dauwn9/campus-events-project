import Link from "next/link";
import { requireAnyRole } from "@/lib/auth";
import { getProfileDetails } from "@/lib/services/users";
import { PageHeading, Panel } from "@/components/workspace/WorkspaceUI";
import ProfileForm from "@/components/workspace/ProfileForm";
import ProfileDetailsForm from "@/components/workspace/ProfileDetailsForm";

export default async function ProfileEditPage() {
  const user = await requireAnyRole("STUDENT", "ORGANIZER", "ADMIN");
  const details = await getProfileDetails(user.id);

  return (
    <>
      <Link className="workspace-back" href="/profile">
        ← Профиль
      </Link>
      <PageHeading
        eyebrow="ЛИЧНЫЙ КАБИНЕТ / РЕДАКТИРОВАНИЕ"
        title="Редактировать профиль"
        text="Имя, пароль, «о себе» и интересы."
      />
      <div className="workspace-columns">
        <Panel title="Основное и безопасность">
          <ProfileForm
            initialValues={{ firstName: user.firstName, lastName: user.lastName }}
            email={user.email}
            group={user.group}
            school={user.school}
          />
        </Panel>
        <Panel title="О себе и интересы">
          <ProfileDetailsForm
            initialAbout={details.about}
            initialInterests={details.interests}
          />
        </Panel>
      </div>
    </>
  );
}
