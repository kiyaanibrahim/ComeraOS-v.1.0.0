"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { cn } from "cn"

import { CompanySetup } from "@/components/setup/company-setup"
import { setupChecklist, setupReadyToSell } from "@/components/setup/setup-checklist"
import { SetupQuestions } from "@/components/setup/setup-questions"
import { SetupStaffGuide, setupStaffGuide, type StaffGuideItem } from "@/components/setup/setup-staff-guide"
import type { SetupAction, SetupData } from "@/components/setup/model"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"

const guideMotion = "transition-[width,height,opacity,transform] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"

export function CompanySettings({
  companyId,
  open,
  welcome = false,
  guided = false,
  onOpenChange,
}: {
  companyId: string | null
  open: boolean
  welcome?: boolean
  guided?: boolean
  onOpenChange: (open: boolean) => void
}) {
  const router = useRouter()
  const [setupData, setSetupData] = useState<SetupData | null>(null)
  const [setupAction, setSetupAction] = useState<SetupAction | null>(null)
  const [setupView, setSetupView] = useState<"operations" | "staff" | null>(null)
  const [canvasView, setCanvasView] = useState<"operations" | "staff">("operations")
  const [staffPage, setStaffPage] = useState(false)
  const [guideOpen, setGuideOpen] = useState(guided)
  const [reloadKey, setReloadKey] = useState(0)
  const openedReady = useRef<boolean | null>(null)
  const checklist = setupChecklist(setupData)
  const readyToSell = setupReadyToSell(checklist)
  const staffGuide = setupStaffGuide(setupData, canvasView)
  const showGuide = guideOpen
  const showToggle = Boolean(setupData) && (guided || !readyToSell || staffPage)
  const remainingGuide = staffPage
    ? staffGuide.filter((item) => !item.done).length
    : checklist.filter((item) => !item.done).length
  const showGuideNotice = showToggle && !guideOpen && remainingGuide > 0

  useEffect(() => {
    if (!open) {
      openedReady.current = null
      setStaffPage(false)
      setSetupView(null)
      setCanvasView("operations")
      setGuideOpen(false)
      setReloadKey(0)
      return
    }
    setGuideOpen(guided)
  }, [guided, open])

  useEffect(() => {
    if (!open) return
    if (!setupData) return
    if (openedReady.current === null) {
      openedReady.current = readyToSell
      if (guided && readyToSell) {
        setStaffPage(true)
        setSetupView("staff")
        setCanvasView("staff")
      }
      return
    }
    if (!openedReady.current && readyToSell) {
      openedReady.current = true
      if (guided || guideOpen) {
        setStaffPage(true)
        setSetupView("staff")
        setCanvasView("staff")
      }
    }
  }, [guideOpen, guided, open, readyToSell, setupData])

  function openBusiness() {
    const slug = setupData?.businesses[0]?.slug
    if (!slug) return
    onOpenChange(false)
    router.push(`/app/${slug}`)
  }

  const reloadSetup = useCallback(() => {
    setReloadKey((key) => key + 1)
  }, [])

  function chooseStaffStep(item: StaffGuideItem) {
    if (item.view) {
      setSetupView(item.view)
      setCanvasView(item.view)
    }
    if (item.action) setSetupAction(item.action)
  }

  function toggleGuide() {
    setGuideOpen((current) => {
      const next = !current
      if (!next) {
        setStaffPage(false)
        setSetupView("operations")
        setCanvasView("operations")
      } else if (readyToSell) {
        setStaffPage(true)
        setSetupView("staff")
        setCanvasView("staff")
      }
      return next
    })
  }

  return (
    <Dialog
      open={open && Boolean(companyId)}
      onOpenChange={(next) => {
        if (!next) {
          setSetupData(null)
          setSetupAction(null)
          setSetupView(null)
          setCanvasView("operations")
          setStaffPage(false)
          setGuideOpen(false)
          setReloadKey(0)
          openedReady.current = null
        }
        onOpenChange(next)
      }}
    >
      <DialogContent
        className="flex h-[min(760px,90dvh)] max-h-[90dvh] w-[min(1120px,calc(100vw-2rem))] max-w-[min(1120px,calc(100vw-2rem))] gap-0 overflow-hidden p-0 sm:max-w-[min(1120px,calc(100vw-2rem))]"
        closeClassName="top-3 right-3 z-30 size-8 rounded-full border-border bg-background hover:bg-muted dark:border-input dark:bg-input/30 dark:hover:bg-input/50"
      >
        <div className="relative flex h-full min-h-0 w-full flex-col overflow-hidden md:flex-row">
          <div
            className={cn(
              "relative z-10 min-h-0 bg-background",
              guideMotion,
              showGuide ? "h-[52%] w-full md:h-full md:w-[58%]" : "h-full w-full",
            )}
          >
            {showToggle ? (
              <Button
                type="button"
                variant={guideOpen ? "secondary" : "outline"}
                className={cn(
                  "relative z-20 h-8",
                  showGuide ? "absolute top-3 right-3" : "absolute top-3 right-14",
                )}
                aria-pressed={guideOpen}
                aria-label={showGuideNotice ? `Show guide, ${remainingGuide} remaining` : undefined}
                onClick={toggleGuide}
              >
                {guideOpen ? "Hide guide" : "Show guide"}
                {showGuideNotice ? (
                  <span className="absolute -top-0.5 -right-0.5 size-2 rounded-full bg-destructive ring-2 ring-background" />
                ) : null}
              </Button>
            ) : null}
            {companyId ? (
              <CompanySetup
                companyId={companyId}
                embedded
                onDataChange={setSetupData}
                requestedAction={setupAction}
                onRequestedActionHandled={() => setSetupAction(null)}
                requestedView={setupView}
                onRequestedViewHandled={() => setSetupView(null)}
                onViewChange={setCanvasView}
                layoutKey={showGuide ? "guide" : "canvas"}
                reserveClose={!showGuide}
                resetOnLeft={showToggle || guided}
                reloadKey={reloadKey}
              />
            ) : null}
          </div>
          <div
            aria-hidden={!showGuide}
            className={cn(
              "relative flex min-h-0 flex-col overflow-hidden",
              guideMotion,
              showGuide
                ? "h-[48%] w-full translate-x-0 opacity-100 md:h-full md:w-[42%]"
                : "pointer-events-none h-0 w-full translate-y-2 opacity-0 md:h-full md:w-0 md:translate-x-3 md:translate-y-0",
            )}
          >
            <div className="min-h-0 flex-1 overflow-y-auto">
              <div className={`flex min-h-full flex-col px-8 pt-20 ${readyToSell ? "pb-28" : "pb-8"}`}>
                <DialogHeader className="items-center gap-2 text-center">
                  <DialogTitle className="w-full text-center text-xl">
                    {staffPage ? "Assign staff" : welcome ? "Finish setting up" : "Operations map"}
                  </DialogTitle>
                  <DialogDescription className="w-full text-center">
                    {staffPage
                      ? "Staff is optional. Use the Staff toggle, add people, then assign them to the store."
                      : readyToSell
                        ? "Your business is ready."
                        : "Set up a business to start selling."}
                  </DialogDescription>
                </DialogHeader>
                <div className="pt-8">
                  {staffPage ? (
                    <SetupStaffGuide items={staffGuide} onSelect={chooseStaffStep} />
                  ) : (
                    <SetupQuestions data={setupData} onSaved={reloadSetup} />
                  )}
                </div>
              </div>
            </div>
            {staffPage ? (
              <DialogFooter className="absolute inset-x-0 bottom-0 mx-0 mb-0 flex-row rounded-none border-t bg-transparent p-4">
                <Button type="button" variant="outline" className="flex-1" onClick={() => onOpenChange(false)}>
                  Assign later
                </Button>
                <Button type="button" className="flex-1" onClick={openBusiness}>
                  Open business
                </Button>
              </DialogFooter>
            ) : readyToSell ? (
              <DialogFooter className="absolute inset-x-0 bottom-0 mx-0 mb-0 rounded-none border-t bg-transparent p-4">
                <Button type="button" className="w-full" onClick={openBusiness}>
                  Open business
                </Button>
              </DialogFooter>
            ) : null}
          </div>
          {showGuide ? null : <DialogTitle className="sr-only">Operations map</DialogTitle>}
        </div>
      </DialogContent>
    </Dialog>
  )
}
