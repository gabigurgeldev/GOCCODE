import { DialogSelect, type DialogSelectOption } from "../ui/dialog-select"
import { createResource, createMemo } from "solid-js"
import { useDialog } from "../ui/dialog"
import { useSDK } from "../context/sdk"
import { getTopRecentSkills, recordSkillUsage } from "@opencode-ai/core/util/recent-skills"

export type DialogSkillProps = {
  onSelect: (skill: string) => void
}

export function DialogSkill(props: DialogSkillProps) {
  const dialog = useDialog()
  const sdk = useSDK()
  dialog.setSize("large")

  const [skills] = createResource(async () => {
    const result = await sdk.client.app.skills()
    return result.data ?? []
  })

  const recentNames = createMemo(() => getTopRecentSkills(5))

  const options = createMemo<DialogSelectOption<string>[]>(() => {
    const list = skills() ?? []
    const maxWidth = Math.max(0, ...list.map((s) => s.name.length))

    const recentOpts: DialogSelectOption<string>[] = recentNames().map((name) => ({
      title: name.padEnd(maxWidth),
      description: undefined,
      value: name,
      category: "Recently Used",
      onSelect: () => {
        recordSkillUsage(name)
        props.onSelect(name)
        dialog.clear()
      },
    }))

    const allOpts: DialogSelectOption<string>[] = list.map((skill) => ({
      title: skill.name.padEnd(maxWidth),
      description: skill.description?.replace(/\s+/g, " ").trim(),
      value: skill.name,
      category: "Skills",
      onSelect: () => {
        recordSkillUsage(skill.name)
        props.onSelect(skill.name)
        dialog.clear()
      },
    }))

    return [...recentOpts, ...allOpts]
  })

  return <DialogSelect title="Skills" placeholder="Search skills..." options={options()} />
}
