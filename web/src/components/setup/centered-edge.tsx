import { BaseEdge, getSmoothStepPath, type EdgeProps } from "@xyflow/react"

export function CenteredStepEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  style,
  data,
}: EdgeProps) {
  const centerY = data && typeof data === "object" && "centerY" in data && typeof data.centerY === "number" ? data.centerY : undefined
  const [path] = getSmoothStepPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
    borderRadius: 0,
    offset: 0,
    centerY,
  })
  return <BaseEdge id={id} path={path} style={style} />
}

export const setupEdgeTypes = { centered: CenteredStepEdge }
