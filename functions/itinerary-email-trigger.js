'use strict';
const {onValueCreated}=require('firebase-functions/v2/database');
const {defineSecret}=require('firebase-functions/params');
const {getDatabase}=require('firebase-admin/database');
const delivery=require('./itinerary-email-delivery');
const config=defineSecret('HP_PROSPECT_EMAIL_CONFIG');
exports.emailPublishedItinerary=onValueCreated({
 ref:'/dashboard/itineraryEmailOutbox/{publicationId}',instance:'helicopteros-personales-default-rtdb',
 region:'us-central1',minInstances:0,maxInstances:2,concurrency:4,timeoutSeconds:540,retry:true,secrets:[config]
},async event=>{
 const publication=event.data.val(),id=event.params.publicationId;
 if(!publication||publication.id!==id)throw Error('Evento de publicación del horario no válido.');
 await delivery.processPublication(getDatabase(),publication,config.value());
});
