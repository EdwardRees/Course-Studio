#!/bin/bash

active=$(lsof -i tcp:3211)

if [[ -n $active ]]; then 
  echo "Server live!";
  bunx decktape http://localhost:3211/$1 exports/$1.pdf
else
  echo "Invalid. Server must be active!"
fi


