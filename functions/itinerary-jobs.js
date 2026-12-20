'use strict';
const {onSchedule}=require('firebase-functions/v2/scheduler');
const {defineSecret}=require('firebase-functions/params');
const {getDatabase}=require('firebase-admin/database');
const {scheduled,scheduledDraft}=require('./itinerary-service');
const emailConfig=defineSecret('HP_PROSPECT_EMAIL_CONFIG');
exports.draftDailyItinerary=onSchedule({schedule:'0 20 * * *',timeZone:'America/Panama',region:'us-central1',minInstances:0,maxInstances:1,retryCount:3},event=>scheduledDraft(getDatabase(),event.scheduleTime||new Date().toISOString()));
exports.publishDailyItinerary=onSchedule({schedule:'15 20 * * *',timeZone:'America/Panama',region:'us-central1',minInstances:0,maxInstances:1,memory:'512MiB',retryCount:3},event=>scheduled(getDatabase(),event.scheduleTime||new Date().toISOString()));
exports.emailModifiedItinerary=onSchedule({schedule:'*/5 * * * *',timeZone:'America/Panama',region:'us-central1',minInstances:0,maxInstances:1,memory:'512MiB',timeoutSeconds:600,retryCount:3,secrets:[emailConfig]},async event=>{
 const db=getDatabase(),now=event.scheduleTime||new Date().toISOString();
 const results=await Promise.allSettled([
  require('./itinerary-email-delivery').retryDue(db,()=>emailConfig.value()),
  require('./itinerary-service').flushModified(db,now)
 ]);
 const failed=results.find(result=>result.status==='rejected');if(failed)throw failed.reason;
});
exports.remindGroundedFlightReservations=onSchedule({schedule:'0 9 * * *',timeZone:'America/Panama',region:'us-central1',minInstances:0,maxInstances:1,retryCount:3},event=>require('./itinerary-service').flushGroundedReminders(getDatabase(),event.scheduleTime||new Date().toISOString()));
